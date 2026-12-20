/** Background of the element around it, cut to the curve of the glass. */
export const Plate = () => <span className="plate" data-plate aria-hidden="true" />

/** A horizontal line along the curve. */
export const Rule = () => (
  <div className="rule" role="presentation">
    <Plate />
  </div>
)
