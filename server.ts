import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function parseGeminiJson<T>(raw: string | undefined): T {
  const cleaned = (raw ?? '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(cleaned || '{}') as T;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada environment server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function stripDataUrlPrefix(base64OrDataUrl: string): { base64: string; mimeType?: string } {
  const match = base64OrDataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { base64: base64OrDataUrl };
}

function extractUpstreamStatus(err: unknown): number {
  if (!err || typeof err !== 'object') return 500;
  const anyErr = err as { status?: number; code?: number; message?: string };
  if (typeof anyErr.status === 'number' && anyErr.status >= 400 && anyErr.status < 600) {
    return anyErr.status;
  }
  if (typeof anyErr.code === 'number' && anyErr.code >= 400 && anyErr.code < 600) {
    return anyErr.code;
  }
  const msg = String(anyErr.message ?? '');
  if (msg.includes('"code":503') || msg.includes('UNAVAILABLE') || msg.includes('high demand')) {
    return 503;
  }
  if (msg.includes('"code":429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('"code":403') || msg.includes('PERMISSION_DENIED')) return 403;
  return 500;
}

function isRetryableError(err: unknown): boolean {
  const status = extractUpstreamStatus(err);
  return status === 503 || status === 429;
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          ...params,
          model,
        });
        return { response, usedModel: model };
      } catch (err) {
        lastError = err;
        if (!isRetryableError(err)) {
          throw err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 650));
        }
      }
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // Endpoint 1: Deteksi otomatis 4 sudut kertas / tanda sudut OCR (0..1000 normalized)
  app.post('/api/ocr-corners', async (req, res) => {
    try {
      const { imageDataUrl, mimeType } = req.body ?? {};
      if (!imageDataUrl || typeof imageDataUrl !== 'string') {
        res.status(400).json({ error: 'Gambar lembar absensi wajib dikirim.' });
        return;
      }

      const parsed = stripDataUrlPrefix(imageDataUrl);
      const ai = getGeminiClient();

      const { response, usedModel } = await generateContentWithFallback(ai, {
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || parsed.mimeType || 'image/jpeg',
                data: parsed.base64,
              },
            },
            {
              text:
                'Analisis foto dokumen daftar hadir ini. ' +
                '1. Tentukan apakah foto ini menampilkan lembar daftar hadir/absensi tabel siswa (isLikelyAttendanceSheet). ' +
                '2. Temukan koordinat 4 sudut kertas atau 4 tanda kotak sudut hitam OCR (Top-Left, Top-Right, Bottom-Left, Bottom-Right) dalam skala 0 sampai 1000 terhadap lebar (x) dan tinggi (y) gambar. ' +
                'Jika sudut kertas pas di tepi gambar, gunakan posisi sudut kertas yang paling akurat.',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isLikelyAttendanceSheet: { type: Type.BOOLEAN },
              reason: { type: Type.STRING },
              tl: {
                type: Type.OBJECT,
                properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
                required: ['x', 'y'],
              },
              tr: {
                type: Type.OBJECT,
                properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
                required: ['x', 'y'],
              },
              bl: {
                type: Type.OBJECT,
                properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
                required: ['x', 'y'],
              },
              br: {
                type: Type.OBJECT,
                properties: { x: { type: Type.NUMBER }, y: { type: Type.NUMBER } },
                required: ['x', 'y'],
              },
            },
            required: ['isLikelyAttendanceSheet', 'reason', 'tl', 'tr', 'bl', 'br'],
          },
        },
      });

      const result = parseGeminiJson<Record<string, unknown>>(response.text);
      res.json({ ...result, usedModel });
    } catch (err) {
      const status = extractUpstreamStatus(err);
      const msg = err instanceof Error ? err.message : 'Gagal mendeteksi sudut lembar.';
      res.status(status).json({ error: msg, code: status });
    }
  });

  // Endpoint 2: OCR Lengkap Daftar Hadir (Validasi, Kelas, Baris Nama, Kolom Tanggal, Kode H/S/I/X)
  app.post('/api/ocr-attendance', async (req, res) => {
    try {
      const { imageDataUrl, mimeType, context } = req.body ?? {};
      if (!imageDataUrl || typeof imageDataUrl !== 'string') {
        res.status(400).json({ error: 'Gambar lembar absensi wajib dikirim.' });
        return;
      }

      const parsed = stripDataUrlPrefix(imageDataUrl);
      const ai = getGeminiClient();

      const expectedContext = JSON.stringify(context ?? {}, null, 2);

      const prompt =
        'Anda adalah sistem OCR presisi tinggi untuk Lembar Daftar Hadir Ekstrakurikuler sekolah di Indonesia.\n' +
        'Konteks lembar yang telah difinalisasi:\n' +
        expectedContext +
        '\n\nTugas Anda menganalisis gambar lembar daftar hadir yang sudah diluruskan ini secara bertahap:\n' +
        '1. VALIDITAS LEMBAR (isValidSheet): Pastikan gambar benar-benar berupa lembar daftar hadir/tabel absensi siswa yang relevan dengan ekstrakurikuler/sekolah pada konteks (bukan foto acak, kertas kosong, atau dokumen lain). Berikan validationReason dalam bahasa Indonesia yang jelas.\n' +
        '2. DETEKSI KELAS & BULAN & BARCODE: Baca label "Kelas:", "Bulan :", judul, dan teks kode di bawah/sepanjang barcode vertikal sebelah kanan jika terlihat.\n' +
        '3. DETEKSI KOLOM TANGGAL (detectedDates): Baca seluruh header kolom tanggal vertikal pada tabel (mis. "06-Okt-26", "07-Nov-26", dll). Jangan masukkan kolom tanggal kosong yang tidak memiliki header tanggal maupun tulisan.\n' +
        '4. DETEKSI BARIS NAMA & OCR KETERANGAN ABSEN (detectedRows): Untuk setiap baris siswa pada tabel (baik di kelompok Putra maupun Putri), baca nomor urut, nama siswa, dan keterangan absensi pada tiap kolom tanggal.\n' +
        '   Aturan pembacaan keterangan absen:\n' +
        '   - "H": jika tertulis huruf H, centang (✓/✔), titik hadir, atau tanda hadir.\n' +
        '   - "S": jika tertulis huruf S (Sakit).\n' +
        '   - "I": jika tertulis huruf I (Izin).\n' +
        '   - "X": jika tertulis huruf X, A, silang (✗), atau strip (-) yang menandakan Alpa/Tidak Hadir.\n' +
        '   - "": jika sel tanggal masih benar-benar kosong / belum diisi.';

      const { response, usedModel } = await generateContentWithFallback(ai, {
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || parsed.mimeType || 'image/jpeg',
                data: parsed.base64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isValidSheet: { type: Type.BOOLEAN },
              validationReason: { type: Type.STRING },
              detectedTitle: { type: Type.STRING },
              detectedClass: { type: Type.STRING },
              detectedMonth: { type: Type.STRING },
              detectedBarcodeText: { type: Type.STRING },
              detectedDates: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              detectedRows: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    rowNo: { type: Type.INTEGER },
                    genderGroup: { type: Type.STRING },
                    detectedName: { type: Type.STRING },
                    marks: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          dateLabel: { type: Type.STRING },
                          rawText: { type: Type.STRING },
                          code: { type: Type.STRING },
                        },
                        required: ['dateLabel', 'rawText', 'code'],
                      },
                    },
                  },
                  required: ['rowNo', 'detectedName', 'marks'],
                },
              },
            },
            required: [
              'isValidSheet',
              'validationReason',
              'detectedClass',
              'detectedMonth',
              'detectedDates',
              'detectedRows',
            ],
          },
        },
      });

      const result = parseGeminiJson<Record<string, unknown>>(response.text);
      res.json({ ...result, usedModel });
    } catch (err) {
      const status = extractUpstreamStatus(err);
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan OCR lembar absensi.';
      res.status(status).json({ error: msg, code: status });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Extracker server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
