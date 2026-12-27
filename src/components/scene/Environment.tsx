import { Environment as ImageBasedLight, Lightformer } from '@react-three/drei'
import { palette } from '../../config/theme'
import { Bookshelves } from './Bookshelves'
import { Desk } from './Desk'
import { Plant } from './Plant'
import { Room } from './Room'

/** The physical workspace: room shell, furniture and the reflections they pick up. */
export function Environment() {
  return (
    <>
      <color attach="background" args={[palette.void]} />
      <fog attach="fog" args={[palette.void, 5, 15]} />

      {/*
        A tiny light studio rendered once into a reflection map. It gives metal, wood
        and plastic believable highlights for the price of one texture lookup.
      */}
      <ImageBasedLight resolution={128} frames={1} environmentIntensity={0.68}>
        <color attach="background" args={['#111a28']} />
        {/* Window */}
        <Lightformer
          intensity={1.6}
          color="#7fa8ff"
          position={[0, 1.5, -5]}
          scale={[4, 3, 1]}
        />
        {/* Ceiling panels */}
        <Lightformer
          intensity={2.4}
          color="#dcebff"
          position={[-1.5, 5, 1]}
          rotation-x={Math.PI / 2}
          scale={[1, 6, 1]}
        />
        <Lightformer
          intensity={1.4}
          color="#dcebff"
          position={[2.5, 5, 1]}
          rotation-x={Math.PI / 2}
          scale={[0.6, 6, 1]}
        />
        {/* Shelf lighting */}
        <Lightformer
          intensity={2}
          color={palette.warm}
          position={[-4.5, 1.5, -3]}
          scale={[2, 3, 1]}
          target={[0, 1, 0]}
        />
      </ImageBasedLight>

      <Room />
      <Bookshelves />
      <Plant position={[-2.36, 0, -1.72]} scale={1.15} />
      <Desk />
    </>
  )
}
