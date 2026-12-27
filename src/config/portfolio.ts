/*
 * Everything the portfolio says. Only confirmed facts belong here: leave a field null or
 * a list empty and the interface labels it as missing, so nothing is ever implied.
 * Projects are in projects.ts, and achievements in achievements.ts.
 */

export interface PortfolioLink {
  label: string
  url: string
}

/** A dated entry: a job or a degree. */
export interface TimelineEntry {
  title: string
  organisation: string
  period: string
  /** A sentence or two about the role, shown above its details. */
  overview?: string
  /** Heading for `details`. With an overview, the details fold away under it. */
  detailsTitle?: string
  details: string[]
  /** Technologies or core areas, shown as tags. */
  areas?: { title: string; items: string[] }
}

interface PortfolioContent {
  name: string
  role: string
  /** Address of a profile photograph. Without one, the sign-in shows the name alone. */
  photo: string | null
  /** One entry per paragraph. */
  about: string[]
  skills: { group: string; items: string[] }[]
  experience: TimelineEntry[]
  education: TimelineEntry[]
  /** The phone number is shown as written, and dialled without its punctuation. */
  contact: { email: string | null; phone: string | null; links: PortfolioLink[] }
}

export const portfolio: PortfolioContent = {
  name: 'Yarasani Charlson',
  role: 'AI Engineer',
  photo: null,
  about: [
    "I'm someone who likes figuring things out, understanding how they work, and finding unique ways to solve problems. I enjoy breaking down complex ideas, looking at things from a market's perspective, and figuring out how they can be made more practical, efficient, and easier to work with.",
    "My interests lie in building AI-powered systems and understanding how different technologies come together. Through my professional experience, I've been getting hands-on exposure to production workflows, AI integration, and the practical challenges involved in building systems that work in real-world environments.",
    "Outside of that, I spend time building personal projects across Generative AI, Machine Learning, and Agentic AI. I enjoy experimenting with new technologies, exploring different approaches, and turning ideas into working solutions that address meaningful problems.",
  ],
  skills: [
    {
      group: 'Generative AI & LLMs',
      items: [
        'Generative AI',
        'LLMs',
        'RAG',
        'Prompt Engineering',
        'Local LLMs',
        'Ollama',
        'Llama',
        'Embeddings',
        'Semantic Search',
      ],
    },
    {
      group: 'Machine Learning',
      items: [
        'Supervised Learning',
        'Unsupervised Learning',
        'Regression',
        'Classification',
        'Clustering',
        'Random Forest',
        'K-Means',
        'Scikit-learn',
      ],
    },
    {
      group: 'Backend & API Development',
      items: [
        'Python',
        'FastAPI',
        'REST APIs',
        'Uvicorn',
        'PostgreSQL',
        'SQLite',
        'Firebase',
        'Streamlit',
      ],
    },
    {
      group: 'Data Science & Analytics',
      items: ['NumPy', 'Pandas', 'SciPy', 'Matplotlib', 'Seaborn'],
    },
    {
      group: 'Data Analytics & Visualization',
      items: [
        'Power BI',
        'Microsoft Excel',
        'Dashboard Development',
        'Exploratory Data Analysis',
        'Data Visualization',
        'Data Interpretation',
      ],
    },
    {
      group: 'Voice AI',
      items: [
        'Speech Recognition',
        'Faster-Whisper',
        'Text-to-Speech',
        'OpenWakeWord',
        'PyAudio',
      ],
    },
    {
      group: 'Developer Tools',
      items: ['Git', 'GitHub', 'VS Code', 'PyCharm', 'Google Colab', 'Ollama'],
    },
  ],
  // In the agreed order
  experience: [
    {
      title: 'AI Intern',
      organisation: 'Tecchash',
      period: '5 October 2026 – 5 January 2027',
      overview:
        'Working on AI backend engineering and integrating AI capabilities into existing production workflows.',
      detailsTitle: 'Responsibilities and contributions',
      // Kept general for public view: no client, project or internal workflow details
      details: [
        'Designed and implemented retrieval workflows for retrieval-augmented generation (RAG) applications.',
        'Worked on retrieving relevant context at different scopes, including historical context.',
        'Implemented structured filtering to retrieve information relevant to the context and application requirements.',
        'Combined results from multiple retrieval sources into a consistent output.',
        'Implemented context-management workflows that make efficient use of retrieved information.',
        'Worked on intent-aware context processing.',
        'Contributed to privacy-conscious development, including personally identifiable information (PII) minimisation, safety scoping and consent checks.',
        'Contributed to authentication and authorisation integration within AI workflows.',
        'Integrated AI workflows with structured databases and vector-search infrastructure.',
        'Tested retrieval and context-management components and their integration with backend services.',
      ],
      areas: {
        title: 'Technologies',
        items: ['Python', 'FastAPI', 'RAG', 'LLMs', 'PostgreSQL', 'Vector Search'],
      },
    },
    {
      title: 'Embedded Systems Intern',
      organisation: 'VS Designs',
      period: 'May – October 2024',
      overview:
        'Worked on embedded systems development through a BLDC fan project, gaining practical experience in motor control, hardware integration and embedded-system monitoring.',
      detailsTitle: 'Responsibilities and contributions',
      details: [
        'Worked on the development of a Brushless DC (BLDC) fan as an embedded systems project.',
        'Explored the working principles of BLDC motors and their electronic control requirements.',
        'Worked with STM32 microcontrollers for embedded motor-control applications.',
        'Contributed to motor-control and monitoring functionality.',
        'Worked with sensor integration for collecting relevant hardware operating information.',
        'Explored hardware-software interaction and the role of microcontrollers in controlling external components.',
        'Worked on integrating embedded hardware components into the overall project.',
        'Gained practical exposure to embedded development, hardware debugging and system-level integration.',
        'Developed an understanding of how electronic components, sensors and controller logic work together in an embedded application.',
      ],
      areas: {
        title: 'Technologies and areas',
        items: [
          'STM32',
          'Embedded Systems',
          'BLDC Motors',
          'Microcontrollers',
          'Sensors',
          'Motor Control',
          'Hardware Integration',
        ],
      },
    },
    {
      title: 'Project Manager',
      organisation: 'IUCEE-EWB HITAM',
      period: '2026–2027',
      overview:
        'Appointed as a Project Manager as part of the IUCEE-EWB HITAM Core Team, with responsibilities involving project coordination, team collaboration and execution of organisational initiatives.',
      detailsTitle: 'Responsibilities and contributions',
      details: [
        'Coordinate project activities and support the execution of planned initiatives.',
        'Organise project tasks and help establish clarity around responsibilities and deliverables.',
        'Coordinate with team members to maintain alignment on project objectives.',
        'Follow up on assigned activities and monitor progress against planned timelines.',
        'Facilitate communication between team members to support smooth project execution.',
        'Support planning, scheduling and coordination of team activities.',
        'Identify coordination gaps and help address issues affecting task completion.',
        'Support collaborative decision-making and ensure that relevant information reaches the team.',
        'Assist in maintaining continuity across project activities and responsibilities.',
        'Take ownership of assigned managerial responsibilities and support the overall functioning of the team.',
      ],
      areas: {
        title: 'Core areas',
        items: [
          'Project Management',
          'Team Coordination',
          'Planning',
          'Task Management',
          'Communication',
          'Collaboration',
          'Execution',
        ],
      },
    },
    {
      title: 'Junior Trainer',
      organisation: 'Soham Academy of Human Excellence',
      period: 'December 2024',
      overview:
        'Selected as a Junior Trainer from a cohort of 60 candidates and involved in guiding fellow and junior students through practical robotics and hands-on technical learning activities.',
      detailsTitle: 'Responsibilities and contributions',
      details: [
        'Guided fellow and junior students through practical robotics training activities.',
        'Introduced students to fundamental robotics concepts and their practical applications.',
        'Assisted students in understanding the relationship between electronic components and robotic systems.',
        'Supported hands-on learning activities involving robotics hardware and electronic systems.',
        'Helped students understand how individual components contribute to the functioning of a robotic system.',
        'Guided students while working with practical exercises and robotics demonstrations.',
        'Supported students in troubleshooting basic issues encountered during practical activities.',
        'Encouraged experimentation and learning through direct interaction with robotics components.',
        'Helped translate theoretical concepts into practical demonstrations and exercises.',
        'Contributed to a collaborative learning environment by supporting students during training sessions.',
      ],
      areas: {
        title: 'Core areas',
        items: [
          'Robotics',
          'Practical Training',
          'Electronics',
          'Student Mentoring',
          'Technical Demonstrations',
          'Hands-on Learning',
        ],
      },
    },
    {
      title: 'Robotics Trainee',
      organisation: 'Soham Academy of Human Excellence',
      period: 'November 2023',
      overview:
        'Participated in a robotics training programme focused on understanding robotics fundamentals, IoT concepts and their application in real-time electronic systems.',
      detailsTitle: 'Training and practical exposure',
      details: [
        'Explored fundamental concepts of robotics and electronic systems through hands-on activities.',
        'Gained practical exposure to IoT fundamentals and their applications in robotics.',
        'Worked with electronic components used in practical robotics implementations.',
        'Explored how sensors and electronic components interact within robotic systems.',
        'Developed an understanding of real-time electronic systems and their role in robotics applications.',
        'Practised connecting and working with hardware components in structured training exercises.',
        'Explored the relationship between hardware components, control logic and system behaviour.',
        'Applied theoretical concepts through practical demonstrations and exercises.',
        'Developed familiarity with the basic workflow involved in building and understanding robotic systems.',
        'Strengthened practical understanding of electronics, IoT and hardware-based applications.',
      ],
      areas: {
        title: 'Core areas',
        items: [
          'Robotics',
          'IoT Fundamentals',
          'Electronics',
          'Sensors',
          'Real-Time Systems',
          'Hardware Integration',
        ],
      },
    },
  ],
  education: [
    {
      title: 'B.Tech, Computer Science (Data Science)',
      organisation: 'HITAM',
      period: '2025–2028',
      details: [],
    },
    {
      title: 'Polytechnic, Embedded Systems',
      organisation: 'Government Institute of Electronics',
      period: '2022–2025',
      details: [],
    },
    {
      title: 'School Education',
      organisation: 'Vista Pearson International School',
      period: '2015–2022',
      details: [],
    },
  ],
  contact: {
    email: 'ccyarasani@gmail.com',
    phone: '+91-8247809064',
    links: [
      { label: 'LinkedIn', url: 'https://linkedin.com/in/yarasani-charlson-081727423/' },
      { label: 'GitHub', url: 'https://github.com/Charlsgit' },
    ],
  },
}
