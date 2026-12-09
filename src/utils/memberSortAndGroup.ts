import type { Member } from '../types/ekskul';

export type MemberGroupingMode = 'none' | 'class' | 'gender' | 'class-gender';

const ROMAN_MAP: Record<string, number> = {
  XII: 12,
  XI: 11,
  X: 10,
  IX: 9,
  VIII: 8,
  VII: 7,
  VI: 6,
  V: 5,
  IV: 4,
  III: 3,
  II: 2,
  I: 1,
};

export function parseClassParts(className: string): { grade: number; section: string } {
  const clean = className.trim().toUpperCase();
  // Match leading Roman numeral (VII, VIII, IX, X, XI, XII, etc.)
  const romanMatch = clean.match(/^(XII|XI|IX|VIII|VII|VI|IV|V|III|II|I|X)(?:\s*[-./]?\s*(.*))?$/);
  if (romanMatch) {
    return {
      grade: ROMAN_MAP[romanMatch[1]] ?? 0,
      section: (romanMatch[2] ?? '').trim(),
    };
  }
  // Match leading Arabic grade number (9A, 9 A, 8B, 7C, 12 IPA 1, etc.)
  const numMatch = clean.match(/^(\d{1,2})(?:\s*[-./]?\s*(.*))?$/);
  if (numMatch) {
    return {
      grade: Number(numMatch[1]) || 0,
      section: (numMatch[2] ?? '').trim(),
    };
  }
  return { grade: 0, section: clean };
}

/**
 * Urut kelas descending tingkat (9 -> 8 -> 7, atau 12 -> 11 -> 10),
 * lalu ascending huruf/subkelas (A, B, C, ...).
 */
export function compareClassNamesDescGradeAscSection(a: string, b: string): number {
  const pa = parseClassParts(a);
  const pb = parseClassParts(b);
  if (pa.grade !== pb.grade) {
    return pb.grade - pa.grade;
  }
  return pa.section.localeCompare(pb.section, 'id', { numeric: true, sensitivity: 'base' });
}

export function compareMemberNameAZ(a: Member, b: Member): number {
  return a.name.trim().localeCompare(b.name.trim(), 'id', { sensitivity: 'base' });
}

export function sortMembersByClassAndName(list: Member[]): Member[] {
  return [...list].sort((a, b) => {
    const clsCmp = compareClassNamesDescGradeAscSection(a.className, b.className);
    if (clsCmp !== 0) return clsCmp;
    return compareMemberNameAZ(a, b);
  });
}

export type GroupedMemberRenderItem =
  | { type: 'group-header'; key: string; label: string; count: number; level: 1 | 2 }
  | { type: 'member'; key: string; member: Member; rowNo: number; zebraIdx: number };

export function buildGroupedMemberItems(
  members: Member[],
  grouping: MemberGroupingMode,
  primarySort: 'class' | 'name' = 'class'
): GroupedMemberRenderItem[] {
  const items: GroupedMemberRenderItem[] = [];
  if (members.length === 0) return items;

  if (grouping === 'none') {
    const sorted =
      primarySort === 'name'
        ? [...members].sort(compareMemberNameAZ)
        : sortMembersByClassAndName(members);
    sorted.forEach((m, idx) => {
      items.push({
        type: 'member',
        key: m.id,
        member: m,
        rowNo: idx + 1,
        zebraIdx: idx,
      });
    });
    return items;
  }

  if (grouping === 'gender') {
    const putra = [...members.filter((m) => m.gender === 'L')].sort((a, b) =>
      primarySort === 'name'
        ? compareMemberNameAZ(a, b)
        : compareClassNamesDescGradeAscSection(a.className, b.className) || compareMemberNameAZ(a, b)
    );
    const putri = [...members.filter((m) => m.gender === 'P')].sort((a, b) =>
      primarySort === 'name'
        ? compareMemberNameAZ(a, b)
        : compareClassNamesDescGradeAscSection(a.className, b.className) || compareMemberNameAZ(a, b)
    );
    let zebra = 0;
    if (putra.length > 0) {
      items.push({ type: 'group-header', key: 'g-L', label: 'Putra', count: putra.length, level: 1 });
      putra.forEach((m, idx) =>
        items.push({ type: 'member', key: m.id, member: m, rowNo: idx + 1, zebraIdx: zebra++ })
      );
    }
    if (putri.length > 0) {
      items.push({ type: 'group-header', key: 'g-P', label: 'Putri', count: putri.length, level: 1 });
      putri.forEach((m, idx) =>
        items.push({ type: 'member', key: m.id, member: m, rowNo: idx + 1, zebraIdx: zebra++ })
      );
    }
    return items;
  }

  // 'class' or 'class-gender'
  const byClass = new Map<string, Member[]>();
  members.forEach((m) => {
    const cls = m.className.trim() || 'Umum';
    const arr = byClass.get(cls) ?? [];
    arr.push(m);
    byClass.set(cls, arr);
  });

  const sortedClasses = Array.from(byClass.keys()).sort(compareClassNamesDescGradeAscSection);
  let zebra = 0;

  sortedClasses.forEach((cls) => {
    const clsMembers = byClass.get(cls) ?? [];
    items.push({
      type: 'group-header',
      key: `cls-${cls}`,
      label: `Kelas ${cls}`,
      count: clsMembers.length,
      level: 1,
    });

    if (grouping === 'class') {
      const sorted = [...clsMembers].sort(compareMemberNameAZ);
      sorted.forEach((m, idx) =>
        items.push({ type: 'member', key: m.id, member: m, rowNo: idx + 1, zebraIdx: zebra++ })
      );
    } else {
      // 'class-gender': Putra then Putri within each class
      const putra = [...clsMembers.filter((m) => m.gender === 'L')].sort(compareMemberNameAZ);
      const putri = [...clsMembers.filter((m) => m.gender === 'P')].sort(compareMemberNameAZ);
      if (putra.length > 0) {
        items.push({
          type: 'group-header',
          key: `cls-${cls}-L`,
          label: `Putra (${cls})`,
          count: putra.length,
          level: 2,
        });
        putra.forEach((m, idx) =>
          items.push({ type: 'member', key: m.id, member: m, rowNo: idx + 1, zebraIdx: zebra++ })
        );
      }
      if (putri.length > 0) {
        items.push({
          type: 'group-header',
          key: `cls-${cls}-P`,
          label: `Putri (${cls})`,
          count: putri.length,
          level: 2,
        });
        putri.forEach((m, idx) =>
          items.push({ type: 'member', key: m.id, member: m, rowNo: idx + 1, zebraIdx: zebra++ })
        );
      }
    }
  });

  return items;
}
