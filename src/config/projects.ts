/*
 * The projects, in the order they are shown. Only confirmed facts belong here: anything
 * left null or empty is shown to visitors as missing. Documentation comes from each
 * public repository's README. Only public work belongs here.
 */

export interface Repository {
  owner: string
  name: string
  /** Address to show for the repository, when not its front page. The README still
   *  comes from the default branch. */
  url?: string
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

/** One of a project's main capabilities, with what it covers. */
export interface Capability {
  title: string
  items: string[]
}

/** One stage of a project's architecture, for the step-by-step walkthrough. */
export interface WalkthroughStep {
  title: string
  text: string
}

export interface Project {
  id: string
  title: string
  /** What kind of project it is, in a few words. */
  tagline: string
  /** Marks the projects to show most prominently. */
  featured?: 'Flagship' | 'Featured'
  summary: string
  /** Main points, shown above the README. */
  highlights: string[]
  /** Capabilities given equal weight, side by side. */
  capabilities?: Capability[]
  /** The architecture, one stage at a time. */
  walkthrough?: { note: string; steps: WalkthroughStep[] }
  /** Public repositories only. */
  repository: Repository | null
  /** Shown when there is no repository to open. */
  repositoryNote?: string
  technologies: string[]
  screenshots: ProjectImage[]
  diagrams: ProjectImage[]
  /** Null while nobody has said whether one exists. */
  demo: Demo | null
  /** Shown in the hologram by Run Project. */
  hologramDemo?: 'vectoria-orb'
  /** The live site Run Project opens, in a new tab. */
  liveUrl?: string
}

const ANALYSIS_STACK = ['Python', 'Pandas', 'NumPy', 'Matplotlib', 'Seaborn', 'scikit-learn']

export const projects: Project[] = [
  {
    id: 'vectoria',
    title: 'Vectoria',
    tagline: 'Local-first AI Voice Assistant',
    featured: 'Flagship',
    summary:
      'Local-first AI voice assistant for Windows, with custom wake-word activation, local speech recognition, local LLM inference and retrieval-augmented generation.',
    highlights: [
      'Custom "Hey Vectoria" wake-word detection using OpenWakeWord.',
      'Speech-to-text with Faster-Whisper, running locally.',
      'Local LLM inference with Ollama and Llama 3.2 1B.',
      'RAG using Sentence Transformers (all-MiniLM-L6-v2) embeddings and FAISS similarity search.',
      'Local knowledge files and conversational memory.',
      'Text-to-speech using pyttsx3.',
      'PySide6 animated orb interface that shows the assistant’s states.',
    ],
    // Checked against the repository's README and its main loop
    walkthrough: {
      note: 'The path depends on the request: not every request needs retrieval or a tool.',
      steps: [
        {
          title: 'Voice input',
          text: 'The microphone is captured through SpeechRecognition and PyAudio.',
        },
        {
          title: 'Wake-word detection',
          text: 'While idle, a custom OpenWakeWord model listens for "Hey Vectoria". Once it is heard, Vectoria answers and records the command.',
        },
        {
          title: 'Speech-to-text',
          text: 'The recording is noise-reduced and transcribed locally by Faster-Whisper.',
        },
        {
          title: 'AI processing',
          text: 'Knowledge questions retrieve relevant passages from local knowledge files, using all-MiniLM-L6-v2 embeddings and a FAISS index. Ollama runs Llama 3.2 1B locally to generate the answer.',
        },
        {
          title: 'Memory and tools',
          text: 'Requests are routed alongside retrieval: things to remember go to the local memory system, and supported utility actions run through dedicated tools.',
        },
        {
          title: 'Text-to-speech',
          text: 'The response is spoken with pyttsx3, using the Microsoft Zira voice where it is available.',
        },
        {
          title: 'Voice response',
          text: 'The orb shows the speaking state while the answer plays. Vectoria then listens for a follow-up, and goes back to waiting for the wake word after a silence.',
        },
      ],
    },
    repository: { owner: 'Charlsgit', name: 'Vectoria' },
    technologies: [
      'Python',
      'Faster-Whisper',
      'Ollama',
      'Llama 3.2 1B',
      'Sentence Transformers',
      'FAISS',
      'OpenWakeWord',
      'PySide6',
      'pyttsx3',
      'PyAudio',
      'SpeechRecognition',
    ],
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
    id: 'vectortex',
    title: 'VectorTex',
    tagline: 'AI Resume Screening & Candidate Intelligence',
    featured: 'Featured',
    summary:
      'Evidence-driven resume screening and candidate analysis, combining deterministic and semantic matching with explainable scoring and ranking.',
    highlights: [
      'FastAPI backend REST API, served with Uvicorn.',
      'Interactive Streamlit dashboard that presents candidate analysis and results.',
    ],
    capabilities: [
      {
        title: 'Resume Screening & Matching',
        items: [
          'Resume parsing',
          'Job-description analysis',
          'Deterministic matching against explicit requirements',
          'Semantic matching with sentence embeddings',
          'Candidate scoring and ranking',
        ],
      },
      {
        title: 'Candidate Intelligence',
        items: [
          'Explainable matching, with supporting evidence',
          'Skill-gap analysis of matched and missing skills',
          'Comparison of shortlisted candidates',
        ],
      },
      {
        title: 'Interview Intelligence',
        items: ['Support for further evaluation of candidates'],
      },
    ],
    repository: { owner: 'Charlsgit', name: 'VectorTex-Product' },
    technologies: [
      'Python',
      'PyMuPDF',
      'Sentence Transformers',
      'scikit-learn',
      'FastAPI',
      'Uvicorn',
      'Streamlit',
      'NumPy',
      'Pandas',
    ],
    screenshots: [],
    diagrams: [],
    demo: null,
  },
  {
    id: 'iucee-ewb-hitam-website',
    title: 'IUCEE-EWB HITAM Website',
    tagline: 'Full-stack Web Development',
    summary:
      'Developed the backend infrastructure for the IUCEE-EWB HITAM website using Python and FastAPI, implementing REST APIs for event management and newsletter subscriptions, SQLAlchemy-based database models, request validation, admin-key protection, CORS configuration, and deployment setup with Render.',
    highlights: [],
    repository: {
      owner: 'Charlsgit',
      name: 'IUCEE-Website',
      url: 'https://github.com/Charlsgit/IUCEE-Website/tree/master',
    },
    liveUrl: 'https://iuceeewb.vercel.app/',
    technologies: [
      'Python',
      'FastAPI',
      'SQLAlchemy',
      'PostgreSQL',
      'Neon',
      'SQLite',
      'Pydantic',
      'Render',
    ],
    screenshots: [],
    diagrams: [],
    demo: null,
  },
  {
    id: 'car-service-prediction',
    title: 'Car Service Prediction',
    tagline: 'Random Forest Classification',
    summary:
      'Machine-learning classification project that predicts whether a car requires service, using a Random Forest classifier on vehicle-condition and service-related features.',
    highlights: [
      'Features include oil quality, engine performance, mileage, tyre wear, HVAC condition and service history.',
      'Data preprocessing, including handling missing values and converting categorical data.',
      'Exploratory data analysis with distribution plots, heatmaps and feature correlation.',
      'Feature selection, model training and evaluation.',
    ],
    repository: { owner: 'Charlsgit', name: 'Car-Service-Prediction-ML-project' },
    technologies: ANALYSIS_STACK,
    screenshots: [],
    diagrams: [],
    demo: null,
  },
  {
    id: 'traffic-accident-hotspot-prediction',
    title: 'Traffic Accident Hotspot Prediction',
    tagline: 'ML & Risk Pattern Analysis',
    summary:
      'Uses the Road Traffic Accident (RTA) dataset to analyse accident patterns, identify high-risk conditions and predict accident severity.',
    highlights: [
      'Hotspots are high-risk accident patterns and conditions, not map locations: the dataset contains no GPS coordinates.',
      'Feature engineering, including an hour-of-day feature extracted from the accident time.',
      'Exploratory analysis of severity by day of week, hour, road surface, and weather and light conditions.',
      'Preprocessing with one-hot encoding and a stratified train-test split.',
      'Random Forest classification of severity as slight, serious or fatal injury.',
    ],
    repository: { owner: 'Charlsgit', name: 'Traffic_Accident_Hotspot_Prediction' },
    technologies: ANALYSIS_STACK,
    screenshots: [],
    diagrams: [],
    demo: null,
  },
  {
    id: 'city-temperature-clustering',
    title: 'City Temperature Clustering',
    tagline: 'K-Means Unsupervised Learning',
    summary: 'Uses K-Means clustering to group cities based on their temperature patterns.',
    highlights: [
      'Preprocessing: extracting numeric values from temperature data, handling missing values and selecting monthly and seasonal features.',
      'Exploratory analysis of yearly and monthly temperature variation across cities.',
      'Feature scaling with StandardScaler.',
      'The elbow method, to choose the number of clusters.',
      'K-Means clustering of the cities.',
    ],
    repository: {
      owner: 'Charlsgit',
      name: 'City-Temperature-Clustering-K-Means-Machine-Learning-Project',
    },
    technologies: ANALYSIS_STACK,
    screenshots: [],
    diagrams: [],
    demo: null,
  },
]
