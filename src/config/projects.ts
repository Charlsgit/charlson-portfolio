/*
 * The projects. Only confirmed facts belong here: anything left null or empty is shown
 * to visitors as missing. Documentation comes from each public repository's README.
 */

export interface Repository {
  owner: string
  name: string
}

export interface ProjectImage {
  src: string
  alt: string
}

/** Why a project has no demonstration, and what it needs to run. */
export interface Demo {
  available: false
  reason: string
  requirements: string[]
}

export interface Project {
  id: string
  title: string
  summary: string
  /** Public repositories only. */
  repository: Repository | null
  /** Shown when there is no repository to open. */
  repositoryNote?: string
  technologies: string[]
  screenshots: ProjectImage[]
  diagrams: ProjectImage[]
  /** Null while nobody has said whether one exists. */
  demo: Demo | null
  /** Shown in the hologram by Run Project, in place of the laptop's demonstration page. */
  hologramDemo?: 'vectoria-orb'
}

export const projects: Project[] = [
  {
    id: 'vectoria',
    title: 'Vectoria',
    summary:
      'AI voice assistant with retrieval-augmented generation, local language-model integration and voice interaction.',
    repository: { owner: 'Charlsgit', name: 'Vectoria' },
    // As listed in the README
    technologies: ['Python', 'Faster-Whisper', 'Ollama', 'FAISS', 'PySide6'],
    screenshots: [],
    diagrams: [],
    hologramDemo: 'vectoria-orb',
    demo: {
      available: false,
      reason:
        'Vectoria is a Windows desktop application, so it cannot run inside a web page.',
      requirements: [
        'Windows with Python and a working microphone',
        'Ollama running the llama3.2:1b model locally',
        'Faster-Whisper and embedding models downloaded to the computer',
      ],
    },
  },
  {
    id: 'candidate-intelligence',
    title: 'Candidate Intelligence',
    summary:
      'Evidence-driven resume screening and candidate analysis using deterministic matching, semantic matching and candidate ranking.',
    repository: null,
    repositoryNote: 'The repository address has not been confirmed yet.',
    technologies: [],
    screenshots: [],
    diagrams: [],
    demo: null,
  },
  {
    id: 'staad',
    title: 'STAAD',
    summary:
      'AI assistant and compliance-oriented architecture involving retrieval, context management and related backend components.',
    repository: null,
    repositoryNote: 'This repository is not public.',
    technologies: [],
    screenshots: [],
    diagrams: [],
    demo: null,
  },
]
