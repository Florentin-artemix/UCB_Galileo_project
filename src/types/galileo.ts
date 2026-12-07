export type RoleCode = 'VISITOR' | 'MEMBER' | 'MODERATOR' | 'ADMIN';
export type PlanCode = 'STANDARD' | 'PREMIUM';
export type AccountType = 'STUDENT' | 'TEACHER' | 'RESEARCHER' | 'OTHER';
export type WorkType = 'TFC' | 'MEMOIRE' | 'PROJET_TUTORE' | 'SYLLABUS' | 'ARTICLE';
export type PublicationStatus = 'en_attente_validation' | 'publié' | 'rejeté';

export interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  institution: string | null;
  faculty: string | null;
  matricule: string | null;
  status?: string;
  roles: string[];
  permissions: string[];
  planCode: PlanCode;
  maxAttachedDocs: number;
  dailyAiMessages: number;
  aiMessagesUsedToday?: number;
  isDemo: boolean;
}

export interface Publication {
  id: string;
  title: string;
  work_type: WorkType;
  author_name: string | null;
  promoter_name: string | null;
  faculty: string | null;
  department: string | null;
  academic_year: string | null;
  domain: string | null;
  abstract: string | null;
  file_id: string | null;
  visibility: string;
  status: PublicationStatus;
  extraction_status: 'non_tentée' | 'extraite' | 'validée';
  rejection_reason?: string | null;
  submitted_by?: string | null;
  validated_by?: string | null;
  validated_at?: string | null;
  page_count?: number;
  last_page?: number;
  last_read_at?: string;
  created_at: string;
  updated_at: string;
}

export interface PublicationPage {
  page_number: number;
  section_label: string | null;
  content: string;
}

export interface MessageSource {
  id: string;
  message_id: string;
  publication_id: string;
  publication_title: string;
  page_number: number | null;
  section_label: string | null;
  excerpt: string | null;
}

export interface SuggestedPublication {
  id: string;
  title: string;
  workType: string;
  authorName: string | null;
  faculty: string | null;
  department: string | null;
  domain: string | null;
  academicYear: string | null;
  abstract: string | null;
  reason: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  status: string;
  created_at: string;
  sources?: MessageSource[];
}

export interface AttachedPublicationSummary {
  id: string;
  title: string;
  work_type: WorkType;
  author_name: string | null;
  faculty?: string | null;
  department?: string | null;
  academic_year: string | null;
  added_at?: string;
}

export interface Conversation {
  id: string;
  user_id: string;
  title: string;
  mode: 'plateforme' | 'document';
  status: string;
  created_at: string;
  updated_at: string;
  attachedPublications: AttachedPublicationSummary[];
  messages?: ChatMessage[];
}

export interface ForumTopic {
  id: string;
  author_id: string;
  author_name: string;
  category: string;
  title: string;
  content: string;
  likes_count: number;
  replies_count?: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ForumReply {
  id: string;
  topic_id: string;
  author_id: string;
  author_name: string;
  content: string;
  created_at: string;
}

export interface BlogArticle {
  id: string;
  title: string;
  category: string;
  reading_minutes: number;
  summary: string;
  content: string;
  author_name: string;
  featured: number;
  image_url: string | null;
  published_at: string;
}

export interface AcademicEvent {
  id: string;
  title: string;
  subtitle: string;
  date_label: string;
  day_badge: string;
  month_badge: string;
  time_range: string;
  location: string;
  tags: string;
  participation_info: string;
  description: string;
  image_url: string | null;
  registrationsCount?: number;
  isRegistered?: boolean;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface ReportItem {
  id: string;
  reporter_id: string;
  resource_type: string;
  resource_id: string;
  target_title: string;
  reason: string;
  status: 'PENDING' | 'RESOLVED' | 'DISMISSED';
  decision_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata: string;
  created_at: string;
}

export interface AISettingsView {
  provider: 'GEMINI' | 'OPENAI' | 'ANTHROPIC' | 'CUSTOM';
  model: string;
  baseUrl: string;
  timeoutSeconds: number;
  maskedKey: string;
  updatedBy: string | null;
  updatedAt: string;
}

export interface StorageSettingsView {
  provider: 'CLOUDFLARE_R2' | 'LOCAL';
  accountId: string;
  bucketName: string;
  accessKeyId: string;
  maskedSecretKey: string;
  publicDomain: string;
  isConfigured: boolean;
  activeBackend: string;
  updatedBy: string | null;
  updatedAt: string;
}

export type AppView =
  | 'HOME'
  | 'LIBRARY'
  | 'PUBLICATION_DETAIL'
  | 'PDF_READER'
  | 'SUBMIT_WORK'
  | 'ASSISTANT'
  | 'COMMUNITY'
  | 'TOPIC_DETAIL'
  | 'NEW_TOPIC'
  | 'BLOG_EVENTS'
  | 'EVENT_DETAIL'
  | 'PREMIUM'
  | 'DASHBOARD'
  | 'MODERATION_ADMIN'
  | 'ABOUT'
  | 'LOGIN'
  | 'REGISTER';
