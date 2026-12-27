/*
 * What hangs on the Wall of Fame. Only confirmed facts belong here: a field left null is
 * shown to visitors as missing. Put certificate images in src/assets/achievements, import
 * them here and set `image`; each one loads with the room. Pictures in `gallery` load
 * only when chosen in the enlarged view.
 */

import codeathonCertificate from '../assets/achievements/01-microsoft-codeathon-certificate.webp'
import codeathonTeamPhoto from '../assets/achievements/05-microsoft-codeathon-team-photo.webp'
import sihCertificate from '../assets/achievements/02-internal-sih-2025-certificate.webp'
import sohamCertificate from '../assets/achievements/03-soham-junior-trainer-certificate.webp'
import iuceeAppointment from '../assets/achievements/04-iucee-project-manager-appointment.webp'

export interface Achievement {
  id: string
  title: string
  /** A stand-in that keeps a space on the wall. Remove once there are real entries. */
  isPlaceholder?: boolean
  image: { src: string; alt: string } | null
  /** More pictures for the enlarged view only, after `image`. The frame shows `image`. */
  gallery?: { src: string; alt: string; label: string }[]
  description: string | null
  organisation: string | null
  date: string | null
}

const placeholder = (number: number): Achievement => ({
  id: `placeholder-${number}`,
  title: `Achievement ${number}`,
  isPlaceholder: true,
  image: null,
  description: null,
  organisation: null,
  date: null,
})

/*
 * Six entries keep the wall's layout: more or fewer would resize and move every frame.
 * Frame titles are kept short, since the card in a frame shows at most three lines.
 */
export const achievements: Achievement[] = [
  {
    id: 'codeathon-microsoft-hyderabad',
    title: '2nd Runner-Up, CODEATHON',
    image: {
      src: codeathonCertificate,
      alt: 'Forge Alumnus Certificate of Achievement certifying that Yarasani Charlson secured 2nd Runner-up position in CODEATHON at Microsoft, Hyderabad, dated 26 September 2026.',
    },
    gallery: [
      {
        src: codeathonTeamPhoto,
        alt: 'The team at the CODEATHON prize presentation, Microsoft Campus, Hyderabad, holding the Forge Alumnus Second Runner-Up cheque for a cash prize of 3,000.',
        label: 'Team photograph',
      },
    ],
    description:
      '2nd Runner-Up at the CODEATHON held at Microsoft, Hyderabad. Prize: INR 3,000.',
    organisation: 'Forge Alumnus Codeathon, Microsoft, Hyderabad',
    date: '26 September 2026',
  },
  {
    id: 'internal-sih-2025',
    title: '1st Position, Internal SIH 2025',
    image: {
      src: sihCertificate,
      alt: 'HITAM Certificate of Appreciation presented to Y. Charlson, Team Xsparks, for securing 1st Position in the Internal Smart India Hackathon 2025.',
    },
    description: '1st Position with Team Xsparks. Prize: INR 7,000.',
    organisation: 'Internal Smart India Hackathon 2025 — HITAM',
    date: null,
  },
  {
    id: 'iucee-ewb-hitam-project-manager',
    title: 'Project Manager, IUCEE-EWB HITAM',
    image: {
      src: iuceeAppointment,
      alt: 'HITAM letter appointing Yarasani Charlson as IUCEE-EWB HITAM Project Manager for the academic year 2026–27.',
    },
    description: 'Appointed as a Project Manager.',
    organisation: 'IUCEE-EWB HITAM',
    date: '2026–2027',
  },
  {
    id: 'soham-academy-junior-trainer',
    title: 'Robotics Junior Trainer',
    image: {
      src: sohamCertificate,
      alt: 'Soham Academy Robotics Junior Trainer Certificate awarded to Y. Charlson for training fellow and junior students in a hands-on Practical Robotics Training Program on 7 December 2024.',
    },
    description: 'Selected as Junior Trainer from a cohort of 60 candidates.',
    organisation: 'Soham Academy of Human Excellence',
    date: 'December 2024',
  },
  placeholder(5),
  placeholder(6),
]
