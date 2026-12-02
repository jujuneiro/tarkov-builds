// weapon: оружие, mods: массив установленных модулей
export function calcBuild(weapon, mods) {
  const wp = weapon.properties;

  // recoilModifier хранится как доля: -0.07 означает -7% отдачи
  const recoilPercent = mods.reduce(
    (sum, m) => sum + (m.properties?.recoilModifier || 0), 0
  );

  const baseErgo = wp.ergonomics ?? wp.defaultErgonomics ?? 0;
  const ergo = mods.reduce(
    (sum, m) => sum + (m.properties?.ergonomics || 0), baseErgo
  );

  const weight = mods.reduce((sum, m) => sum + (m.weight || 0), weapon.weight);

  const k = 1 + recoilPercent;
  return {
    recoilVertical: Math.round(wp.recoilVertical * k),
    recoilHorizontal: Math.round(wp.recoilHorizontal * k),
    ergonomics: Math.round(ergo * 10) / 10,
    weight: Math.round(weight * 1000) / 1000,
  };
}
