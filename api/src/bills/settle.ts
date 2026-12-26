export interface Balance {
  personId: string;
  cents: number;
}

export interface Transfer {
  fromId: string;
  toId: string;
  cents: number;
}

export const EXACT_LIMIT = 12;

export function settle(balances: Balance[]): Transfer[] {
  const open = balances.filter(({ cents }) => cents !== 0);
  if (open.reduce((sum, { cents }) => sum + cents, 0) !== 0) throw new Error('Os saldos não fecham em zero');
  const groups = open.length <= EXACT_LIMIT ? zeroSumGroups(open) : [open];
  return groups.flatMap(payOff);
}

function zeroSumGroups(open: Balance[]): Balance[][] {
  const everyone = (1 << open.length) - 1;
  const sums = new Array<number>(everyone + 1).fill(0);
  const groupCount = new Array<number>(everyone + 1).fill(0);
  const lastJoined = new Array<number>(everyone + 1).fill(0);

  for (let members = 1; members <= everyone; members++) {
    let most = -1;
    for (const [index, { cents }] of open.entries()) {
      const others = members ^ (1 << index);
      if (others > members) continue;
      sums[members] = sums[others]! + cents;
      if (groupCount[others]! > most) {
        most = groupCount[others]!;
        lastJoined[members] = index;
      }
    }
    groupCount[members] = most + Number(sums[members] === 0);
  }

  const groups: Balance[][] = [];
  let group: Balance[] = [];
  for (let members = everyone; members > 0; ) {
    const index = lastJoined[members]!;
    group.push(open[index]!);
    members ^= 1 << index;
    if (sums[members] === 0) {
      groups.push(group);
      group = [];
    }
  }
  return groups;
}

function payOff(group: Balance[]): Transfer[] {
  const bySize = (a: Balance, b: Balance) => b.cents - a.cents;
  const creditors = group.filter(({ cents }) => cents > 0).map((creditor) => ({ ...creditor }));
  const debtors = group
    .filter(({ cents }) => cents < 0)
    .map(({ personId, cents }) => ({ personId, cents: -cents }))
    .sort(bySize);

  const transfers: Transfer[] = [];
  for (const debtor of debtors) {
    while (debtor.cents > 0) {
      creditors.sort(bySize);
      const creditor = creditors.find(({ cents }) => cents === debtor.cents) ?? creditors[0]!;
      const cents = Math.min(debtor.cents, creditor.cents);
      transfers.push({ fromId: debtor.personId, toId: creditor.personId, cents });
      debtor.cents -= cents;
      creditor.cents -= cents;
    }
  }
  return transfers;
}
