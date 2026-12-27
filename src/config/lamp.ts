import { layout } from './theme'

/*
 * The desk lamp: just beside the laptop's left rear corner, turned so its light bar runs
 * along the laptop's width. Its switch is a button on the base, on the side facing him.
 */
export const lamp = {
  position: [-0.351, layout.deskTop, -0.268] as [x: number, y: number, z: number],
  yaw: 0.45,
  /** The switch's centre, in the lamp's own frame: on top of the base, towards the front. */
  switch: [0.03, 0.019, 0.045] as [x: number, y: number, z: number],
  /** The button: a short cylinder standing on the base (1.6cm tall), 2mm of travel. */
  button: { radius: 0.011, height: 0.006, travel: 0.002 },
}

/** The centre of the button's top face in the room, where the fingertip presses it. */
export const switchTop = ((): [x: number, y: number, z: number] => {
  const [x, y, z] = lamp.switch
  const cos = Math.cos(lamp.yaw)
  const sin = Math.sin(lamp.yaw)
  return [
    lamp.position[0] + x * cos + z * sin,
    lamp.position[1] + y + lamp.button.height / 2,
    lamp.position[2] - x * sin + z * cos,
  ]
})()
