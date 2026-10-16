// ATF licence number: regn-dist-cnty-type-xprdte-seqn. Id drops the expiry code so it is stable across renewals.
export function licenseNumber(r) {
  return [r.lic_regn, r.lic_dist, r.lic_cnty, r.lic_type, r.lic_xprdte, r.lic_seqn].map(s => String(s ?? "").trim()).join("-");
}
export function licenseId(number) {
  const p = String(number).split("-");
  if (p.length !== 6 || p.some(x => !x)) throw new Error("Invalid licence number");
  return `tervory_lic_${p[0]}${p[1]}${p[2]}${p[3]}${p[5]}`;
}
