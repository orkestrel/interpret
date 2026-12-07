# Quantity Measure, Unit Conversion, and Law G Compounds

How `compileEntities`, `computeQuantityValue`, and `computeQuantitySum` resolve unmeasured parity, linear physical conversion, affine temperature shifts, exact decimal bounds, currency isolation, duration-fiber boundaries, out-of-table vetoes, descending compound sums, and `count` `parts` gates (`R3C-1`, `R3C-3`, `R3C-7`).

## Reading

- A row fires when `scenario` matches the extraction or conversion case under test.
- `outcome` is `bound`, `converted`, `summed`, `dimension`, `part`, `precision`, or `overflow`.
- `valueMatch` is `exact` when the compiled entity value equals the exact target value and `absent` when refused without binding.

## Axes

| column     | part      | from                                                                                                                                                                                                                                                                                                                    |
| ---------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| scenario   | condition | `unmeasuredParity`, `sameUnitLength`, `linearConvertLength`, `linearConvertVolume`, `affineTemperature`, `exactSixDecimalRefused`, `overflowConversion`, `currencyIsolation`, `crossFiberDuration`, `outOfTableUnit`, `compoundDescendingSum`, `compoundNonDescending`, `countPartsRefusal`, or `countNonPartAdmission` |
| outcome    | outcome   | `bound`, `converted`, `summed`, `dimension`, `part`, `precision`, or `overflow`                                                                                                                                                                                                                                         |
| valueMatch | outcome   | `exact` or `absent`                                                                                                                                                                                                                                                                                                     |

## Rows

| id         | scenario               | outcome   | valueMatch | why                                                                                                             | state | today |
| ---------- | ---------------------- | --------- | ---------- | --------------------------------------------------------------------------------------------------------------- | ----- | ----- |
| measure-1  | unmeasuredParity       | bound     | exact      | Rules omitting `measure` retain byte-identical unmeasured binding behavior without unit conversion or veto.     | holds |       |
| measure-2  | sameUnitLength         | bound     | exact      | Measured inputs already in the target unit preserve exact value and include the trailing unit span.             | holds |       |
| measure-3  | linearConvertLength    | converted | exact      | Compatible linear units convert in exact `BigInt` rationals (`2.5 km` to `2500` meters).                        | holds |       |
| measure-4  | linearConvertVolume    | converted | exact      | US liquid `gallon` converts to exact `liter` fractions within six decimal places (`1000 gal` to `3785.411784`). | holds |       |
| measure-5  | affineTemperature      | converted | exact      | Temperature conversions apply exact affine Kelvin shifts (`68°F` to `20` Celsius).                              | holds |       |
| measure-6  | exactSixDecimalRefused | precision | absent     | Terminating or repeating fractions requiring seven or more decimal places (`100°F` to `°C`) refuse `precision`. | holds |       |
| measure-7  | overflowConversion     | overflow  | absent     | Converted magnitudes past `Number.MAX_SAFE_INTEGER` refuse `overflow` rather than losing integer exactness.     | holds |       |
| measure-8  | currencyIsolation      | dimension | absent     | Currencies are pairwise isolated, refusing `EUR` against a `usd` target with `dimension`.                       | holds |       |
| measure-9  | crossFiberDuration     | dimension | absent     | Fixed and calendar duration fibers stay disconnected, refusing `month` against a `day` target.                  | holds |       |
| measure-10 | outOfTableUnit         | dimension | absent     | Recognized out-of-table units such as `watts` refuse `dimension` on measured fields (`D24`).                    | holds |       |
| measure-11 | compoundDescendingSum  | summed    | exact      | Strictly descending same-base joined quantities sum cleanly in `computeQuantitySum` (`5h and 30m` to `5.5`).    | holds |       |
| measure-12 | compoundNonDescending  | part      | absent     | Joined same-dimension units that fail strict descending order (`5h and 7h`) refuse `part` (`Law G`).            | holds |       |
| measure-13 | countPartsRefusal      | part      | absent     | Anchored counts joined to declared `parts` nouns (`2 adults and 2 children`) refuse `part` (`Law G`).           | holds |       |
| measure-14 | countNonPartAdmission  | bound     | exact      | Anchored counts joined to undeclared non-part items (`3 people and 2 beds`) admit cleanly without refusal.      | holds |       |
