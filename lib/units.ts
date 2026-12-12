export const ML_PER_OZ = 29.5735;
/** One stepper notch in oz mode. */
export const OZ_STEP_ML = 0.25 * ML_PER_OZ;

export type Units = "oz" | "ml";

export const ozToMl = (oz: number) => oz * ML_PER_OZ;
export const mlToOz = (ml: number) => ml / ML_PER_OZ;

/** Round to the nearest 0.25 oz, returned in ml. */
export const roundToQuarterOzMl = (ml: number) => ozToMl(Math.round(mlToOz(ml) * 4) / 4);

export function formatVolume(ml: number, units: Units, opts: { unit?: boolean } = {}): string {
  const showUnit = opts.unit ?? true;
  if (units === "ml") {
    const v = Math.round(ml);
    return showUnit ? `${v} ml` : `${v}`;
  }
  const oz = mlToOz(ml);
  // Show quarters cleanly (2.25), otherwise one decimal.
  const quarter = Math.round(oz * 4) / 4;
  const v = Math.abs(quarter - oz) < 0.02 ? trimZeros(quarter.toFixed(2)) : oz.toFixed(1);
  return showUnit ? `${v} oz` : v;
}

function trimZeros(s: string) {
  return s.replace(/\.?0+$/, "") || "0";
}
