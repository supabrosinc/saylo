export interface ContactProfile {
  id: string;
  name: string;
  avatar: any;
  avatarKey: string;
  bgColor: string;
  handle: string;
  phone: string;
  bio: string;
  status: string;
  lastSeen: string;
  lastMessage: string;
  mediaCount: number;
  groupsInCommon: number;
  time: string;
}

export const AVATARS_MAP: Record<string, any> = {
  saad: require('@/assets/images/avatars/saad.png'),
  caroline: require('@/assets/images/avatars/caroline.png'),
  steve: require('@/assets/images/avatars/steve.png'),
  gregory: require('@/assets/images/avatars/gregory.png'),
  rosalie: require('@/assets/images/avatars/rosalie.png'),
  julie: require('@/assets/images/avatars/julie.png'),
  rafael: require('@/assets/images/avatars/rafael.png'),
  katherine: require('@/assets/images/avatars/katherine.png'),
  terrence: require('@/assets/images/avatars/terrence.png'),
  alyssa: require('@/assets/images/avatars/alyssa.png'),
  andrew: require('@/assets/images/avatars/andrew.png'),
  dixie: require('@/assets/images/avatars/dixie.png'),
};

export const CONTACTS_DATA: ContactProfile[] = [
  {
    id: '1',
    name: 'Rafael Mante',
    avatarKey: 'rafael',
    avatar: AVATARS_MAP.rafael,
    bgColor: '#FEE2E2',
    handle: '@rafaelmante',
    phone: '+1 (555) 234-8901',
    bio: 'Product Designer @ Saylo. Designing playful, minimal experiences.',
    status: 'Working on component variants 🎨',
    lastSeen: 'Active now',
    lastMessage: 'Figma ipsum component variant main',
    mediaCount: 34,
    groupsInCommon: 4,
    time: '19:45',
  },
  {
    id: '2',
    name: 'Katherine Bernhard',
    avatarKey: 'katherine',
    avatar: AVATARS_MAP.katherine,
    bgColor: '#E0F2FE',
    handle: '@kbernhard',
    phone: '+1 (555) 782-9014',
    bio: 'Frontend Architect. Building responsive mobile & web apps.',
    status: 'In flow mode 🎧',
    lastSeen: 'Active 5m ago',
    lastMessage: 'Figma',
    mediaCount: 22,
    groupsInCommon: 3,
    time: '19:45',
  },
  {
    id: '3',
    name: 'Terrence Lemke',
    avatarKey: 'terrence',
    avatar: AVATARS_MAP.terrence,
    bgColor: '#DCFCE7',
    handle: '@terrence_l',
    phone: '+1 (555) 349-1102',
    bio: 'Outdoor enthusiast & UI developer. Exploring new design tokens.',
    status: 'Available for design review 🚀',
    lastSeen: 'Active now',
    lastMessage: 'Figma ipsum component variant main',
    mediaCount: 19,
    groupsInCommon: 2,
    time: '19:45',
  },
  {
    id: '4',
    name: 'Alyssa Wisozk-Kihn',
    avatarKey: 'alyssa',
    avatar: AVATARS_MAP.alyssa,
    bgColor: '#FFE4E6',
    handle: '@alyssawk',
    phone: '+1 (555) 901-4432',
    bio: 'UX Researcher. Gathering user feedback for next-gen chats.',
    status: 'Conducting user tests 📋',
    lastSeen: 'Active 20m ago',
    lastMessage: 'Figma ipsum component variant main',
    mediaCount: 28,
    groupsInCommon: 5,
    time: '19:45',
  },
  {
    id: '5',
    name: 'Andrew Legros',
    avatarKey: 'andrew',
    avatar: AVATARS_MAP.andrew,
    bgColor: '#FEF3C7',
    handle: '@andrew_legros',
    phone: '+1 (555) 612-8873',
    bio: 'Design Systems Lead. Tokens, variants, and component libraries.',
    status: 'Reviewing pull requests ☕',
    lastSeen: 'Active now',
    lastMessage: 'Figma',
    mediaCount: 45,
    groupsInCommon: 6,
    time: '19:45',
  },
  {
    id: '6',
    name: 'Dixie Haag',
    avatarKey: 'dixie',
    avatar: AVATARS_MAP.dixie,
    bgColor: '#EDE9FE',
    handle: '@dixiehaag',
    phone: '+1 (555) 438-9921',
    bio: 'Brand & Motion Designer. Crafting smooth micro-animations.',
    status: 'Animating SVG icons ✨',
    lastSeen: 'Active 12m ago',
    lastMessage: 'Figma ipsum component variant main',
    mediaCount: 52,
    groupsInCommon: 3,
    time: '19:45',
  },
];

export function getContactById(id: string): ContactProfile {
  return CONTACTS_DATA.find((c) => c.id === id) || CONTACTS_DATA[0];
}
