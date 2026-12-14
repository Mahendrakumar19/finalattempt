/* eslint-disable @next/next/no-img-element */
'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Users,
  LogOut,
  RefreshCw,
  AlertTriangle,
  ExternalLink,
  Plus,
  Trash2,
  Edit3,
  Award,
  FileText,
  Bookmark,
  BookOpen,
  Layers,
  FolderOpen,
  Sun,
  Moon,
  Menu,
  MessageSquare,
  Download,
  Sparkles,
  Flame,
  Truck,
  X,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  UserCheck,
  ShieldCheck,
  ArrowUpRight,
  Bell,
  Upload,
  Image as ImageIcon,
  Check,
  Loader2,
  Zap,
  Sliders
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTheme } from '@/context/ThemeContext';
import SystemControlsCMS from '@/components/admin/SystemControlsCMS';
import { useLocale } from '@/context/LocaleContext';
import { db, DynamicCurrentAffairEdition, DynamicCurrentAffairArticle, ResultTopper, PromoBannerConfig } from '@/services/db';
import { extractContentKeywords, resolveAutoTags } from '@/utils/tagGenerator';
import Image from 'next/image';

// 🚀 Performance Optimization: Lazy load heavy sub-CMS panels on demand
const RichTextEditor = dynamic(() => import('@/components/RichTextEditor'), {
  loading: () => <div className="p-8 text-center text-xs text-slate-400">Loading editor canvas...</div>,
  ssr: false
});
const MediaDashboard = dynamic(() => import('@/components/MediaDashboard'), {
  loading: () => <div className="p-8 text-center text-xs text-slate-400">Loading media library...</div>
});
const MediaPicker = dynamic(() => import('@/components/MediaPicker'));
const SyllabusStrategyCMS = dynamic(() => import('@/components/SyllabusStrategyCMS'));
const PYQsManagerCMS = dynamic(() => import('@/components/PYQsManagerCMS'));
const NCERTBooksManagerCMS = dynamic(() => import('@/components/NCERTBooksManagerCMS'));
const NcertStyleResourceCMS = dynamic(() => import('@/components/NcertStyleResourceCMS'));
const TestSeriesAdmin = dynamic(() => import('@/components/admin/TestSeriesAdmin'));
const DailyQuizCMS = dynamic(() => import('@/components/DailyQuizCMS'));
const CustomPagesCMS = dynamic(() => import('@/components/CustomPagesCMS'));
const MainsEvaluationCMS = dynamic(() => import('@/components/MainsEvaluationCMS'));
const PromoOverlayModal = dynamic(() => import('@/components/PromoOverlayModal'));
const AdminChatPanel = dynamic(() => import('@/components/admin/AdminChatPanel'));
const BookOrdersCMS = dynamic(() => import('@/components/admin/BookOrdersCMS'));
const OffersAndNotificationsCMS = dynamic(() => import('@/components/admin/OffersAndNotificationsCMS'));
const MockLeaderboardCMS = dynamic(() => import('@/components/admin/MockLeaderboardCMS'));
const ClaudeCurrentAffairsModal = dynamic(() => import('@/components/admin/ClaudeCurrentAffairsModal').then(m => m.ClaudeCurrentAffairsModal));

type AdminTab = 'Dashboard' | 'Student Chats' | 'Book Orders' | 'Books & Publications' | 'Offers & Notifications' | 'Home' | 'About' | 'Contact' | 'PYQ' | 'NCERT' | 'Publications' | 'Useful Documents' | 'Rapid Revision' | 'Value Addition' | 'Toppers Copies' | 'Quick Revision' | 'Blogs' | 'Paper Results' | 'Users' | 'Courses' | 'Test Series' | 'Daily Quiz' | 'Mains Evaluation' | 'Leads' | 'Media Library' | 'Exams & Syllabus' | 'Current Affairs' | 'System Rules' | 'Super Admin Console';



interface SiteSettings {
  heroTitle: string;
  heroSubtitle: string;
  tagline: string;
  heroImageUrl?: string;
  visitorsCount?: number;
  contactTitle?: string;
  contactSubtitle?: string;
  contactAddress?: string;
  contactPhone?: string;
  contactEmail?: string;
  contactHours?: string;
  whatsappLink?: string;
  telegramLink?: string;
  googleMapUrl?: string;
  aboutTitle?: string;
  aboutSubtitle?: string;
  aboutMission?: string;
  aboutVision?: string;
  aboutValues?: string;
  aboutMethodology?: { title: string; desc: string }[];
  announcements?: { date: string; text: string; link?: string; isNew?: boolean; createdAt?: string }[];
  featureFlags?: Record<string, unknown>;
  promoBanner?: PromoBannerConfig | null;
}

interface Lead {
  id: string;
  fullName: string;
  mobile: string;
  email?: string;
  targetExam: string;
  status: string;
  createdAt: string;
}

interface CurrentAffairArticle {
  id: string;
  title: string;
  category: string;
  publishDate: string;
  summary: string;
  content: string;
  relevance?: string;
  context?: string;
  analysis?: string;
  wayForward?: string;
  practiceQuestion?: string;
  language?: string;
  title_hi?: string;
  summary_hi?: string;
  content_hi?: string;
  publish_target?: string;
  publishTarget?: string;
}

interface BlogItem {
  id: string;
  title: string;
  slug?: string;
  publishDate: string;
  readTime: string;
  category: string;
  content: string;
  imageUrl?: string;
  cover_image_url?: string;
  seoTitle?: string;
  seoKeywords?: string;
  seoDescription?: string;
  canonicalUrl?: string;
  blurb?: string;
  blurb_hi?: string;
  title_hi?: string;
  content_hi?: string;
  author?: string;
  author_name?: string;
  author_image?: string;
  authorImage?: string;
  language?: string;
  publish_target?: string;
  publishTarget?: string;
  tags?: string[];
  createdAt?: string;
  customHtml?: string;
}

interface ResourceDownload {
  id: string;
  title: string;
  size: string;
  type: string;
  downloadCount: number;
  url: string;
  category?: string;
  subcategory?: string;
}

interface Course {
  id: string;
  slug?: string;
  title: string;
  exam?: string;
  category: string;
  description: string;
  fee: number | string;
  originalPrice?: number | string | null;
  discount?: string | null;
  duration: string;
  schedule: string;
  courseFormat?: string;
  thumbnailUrl?: string;
  syllabusPdfUrl?: string;
  isPublished: boolean;
}

interface StudentEnrollmentInfo {
  id: string;
  courseId: string;
  courseTitle: string;
  batch: string;
  paymentOrderId: string;
  paymentStatus: string;
  amountPaid: number;
  enrolledAt: string;
}

interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  mobile?: string;
  rollNumber?: string;
  avatarUrl?: string;
  role: 'student' | 'faculty' | 'admin' | 'evaluator' | 'content_manager' | 'counselor';
  targetExam?: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string;
  enrollments?: StudentEnrollmentInfo[];
}

export default function AdminPortal() {
  const [activeTab, setActiveTab] = useState<AdminTab>('Dashboard');
  const [backendOffline, setBackendOffline] = useState(false);

  // States for CMS collections
  const [settings, setSettings] = useState<SiteSettings>({
    heroTitle: '72nd BPSC Preparation Starts Here',
    heroSubtitle: 'Personalized mentorship, smart study tools, and Bihar-focused content designed to help you clear BPSC with confidence.',
    tagline: 'One Mentor. One Strategy. One Final Attempt.',
    heroImageUrl: ''
  });
  const [leadsList, setLeadsList] = useState<Lead[]>([]);
  const [caList, setCaList] = useState<CurrentAffairArticle[]>([]);
  const [blogsList, setBlogsList] = useState<BlogItem[]>([]);
  const [resourcesList, setResourcesList] = useState<ResourceDownload[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [facultyList, setFacultyList] = useState<Record<string, string>[]>([]);
  const [toppersList, setToppersList] = useState<ResultTopper[]>([]);
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'student' | 'faculty' | 'admin' | 'evaluator' | 'content_manager' | 'counselor'>('all');
  const [selectedUserModal, setSelectedUserModal] = useState<UserProfile | null>(null);
  const [editUserForm, setEditUserForm] = useState<Partial<UserProfile>>({});

  // Faculty & Topper Popup Modal States
  const [facultyModal, setFacultyModal] = useState<{ isOpen: boolean; data: Record<string, string> | null }>({ isOpen: false, data: null });
  const [topperModal, setTopperModal] = useState<{ isOpen: boolean; data: ResultTopper | null }>({ isOpen: false, data: null });

  const [coursesList, setCoursesList] = useState<Course[]>([]);
  const [editMode, setEditMode] = useState(false);

  // Dynamic Current Affairs states
  const [dynamicEditionsList, setDynamicEditionsList] = useState<DynamicCurrentAffairEdition[]>([]);
  const [editingEdition, setEditingEdition] = useState<DynamicCurrentAffairEdition | null>(null);
  const [editingArticle, setEditingArticle] = useState<Partial<DynamicCurrentAffairArticle> | null>(null);
  const [activeArticleCategory, setActiveArticleCategory] = useState<'NATIONAL' | 'INTERNATIONAL' | 'BIHAR' | 'ARUNACHAL' | 'UP' | 'EDITORIAL' | 'PLACES_IN_NEWS'>('NATIONAL');
  const [isEditionModalOpen, setIsEditionModalOpen] = useState(false);
  const [isArticleModalOpen, setIsArticleModalOpen] = useState(false);
  const [isClaudeImportOpen, setIsClaudeImportOpen] = useState(false);
  const [isAutoGeneratingNews, setIsAutoGeneratingNews] = useState(false);
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [coverIdea, setCoverIdea] = useState('');
  const [autoDraftDate, setAutoDraftDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [caSubTab, setCaSubTab] = useState<'daily' | 'mains' | 'aggregation'>('daily');
  const [booksSubTab, setBooksSubTab] = useState<'orders' | 'publications'>('orders');

  // Aggregation controls & preview states
  const [weeklyFromDate, setWeeklyFromDate] = useState<string>(() => new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0]);
  const [weeklyToDate, setWeeklyToDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [monthlyYear, setMonthlyYear] = useState<string>(() => String(new Date().getFullYear()));
  const [monthlyMonth, setMonthlyMonth] = useState<string>(() => String(new Date().getMonth() + 1).padStart(2, '0'));
  const [yearlyYear, setYearlyYear] = useState<string>(() => String(new Date().getFullYear()));
  const [yearlyCombineAvailableOnly, setYearlyCombineAvailableOnly] = useState<boolean>(false);

  const [aggregationPreview, setAggregationPreview] = useState<{
    type?: string;
    fromDate?: string;
    toDate?: string;
    monthName?: string;
    year?: string;
    isUpdate?: boolean;
    totalArticles?: number;
    articleCount?: number;
    availableCount?: number;
    missingCount?: number;
    missingMonths?: string[];
    dailyEditionsCount?: number;
    compilationsCount?: number;
    categoriesCount?: number;
    categoryStats?: Record<string, number>;
    [key: string]: unknown;
  } | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState<boolean>(false);
  const [aggregationExecuting, setAggregationExecuting] = useState<boolean>(false);
  const [aggregationMsg, setAggregationMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals visibility states
  const [activeModal, setActiveModal] = useState<{ type: 'add' | 'edit'; index?: number } | null>(null);

  // YouTube Sync Console States
  const [youtubeStatus, setYoutubeStatus] = useState<{ lastSyncTime: string | null; videosSynced: number; status: string; error: string | null }>({ lastSyncTime: null, videosSynced: 0, status: 'IDLE', error: null });
  const [syncingYoutube, setSyncingYoutube] = useState(false);

  // Local Storage Auth & Super Admin state
  const [isMounted, setIsMounted] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminRole, setAdminRole] = useState<'superadmin' | 'admin' | 'evaluator' | 'content_manager' | 'counselor'>('admin');
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('admin_sidebar_collapsed', String(next));
      }
      return next;
    });
  };

  const { theme, toggleTheme } = useTheme();
  const { locale, setLocale } = useLocale();

  useEffect(() => {
    queueMicrotask(() => {
      setIsMounted(true);
      const token = localStorage.getItem('admin_token');
      const superFlag = localStorage.getItem('is_super_admin') === 'true';
      const savedAdminRole = localStorage.getItem('admin_assigned_role') as 'superadmin' | 'admin' | 'evaluator' | 'content_manager' | 'counselor' | null;
      if (token) setAdminToken(token);
      if (superFlag) {
        setIsSuperAdmin(true);
        setAdminRole('superadmin');
      } else if (savedAdminRole) {
        setAdminRole(savedAdminRole);
      }

      const savedCollapsed = localStorage.getItem('admin_sidebar_collapsed');
      if (savedCollapsed === 'true') {
        setIsSidebarCollapsed(true);
      }

      // Restore working tab on refresh
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const urlTab = urlParams.get('tab') as AdminTab | null;
        const savedTab = localStorage.getItem('admin_active_tab') as AdminTab | null;
        const validTab = urlTab || savedTab;
        if (validTab) {
          setActiveTab(validTab);
        }
      } catch (err) {
        console.error('Failed restoring active tab:', err);
      }
    });
  }, []);

  // Sync activeTab state to localStorage & URL query param
  useEffect(() => {
    if (isMounted && activeTab) {
      try {
        localStorage.setItem('admin_active_tab', activeTab);
        const url = new URL(window.location.href);
        if (url.searchParams.get('tab') !== activeTab) {
          url.searchParams.set('tab', activeTab);
          window.history.replaceState(null, '', url.pathname + url.search);
        }
      } catch {}
    }
  }, [activeTab, isMounted]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      // Use same-origin /api rewrite so httpOnly cookies are always set on the frontend domain
      const res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.data?.accessToken) {
        setAuthError(data?.error || 'Invalid administrator credentials.');
        return;
      }
      const token = data.data.accessToken as string;
      const superAdmin = Boolean(data.data.isSuperAdmin);
      localStorage.setItem('admin_token', token);
      if (superAdmin) {
        localStorage.setItem('is_super_admin', 'true');
      } else {
        localStorage.removeItem('is_super_admin');
      }
      setAdminToken(token);
      setIsSuperAdmin(superAdmin);
    } catch {
      setAuthError('Unable to reach authentication server.');
    }
  };

  const handleAdminLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {}
    localStorage.removeItem('admin_token');
    localStorage.removeItem('is_super_admin');
    localStorage.removeItem('admin_assigned_role');
    setAdminToken(null);
    setIsSuperAdmin(false);
    setAdminRole('admin');
  };

  // Form states for CRUD operations
  const [caForm, setCaForm] = useState<CurrentAffairArticle>({ id: '', title: '', category: 'GS Paper II', publishDate: '', summary: '', content: '', relevance: '', context: '', analysis: '', wayForward: '', practiceQuestion: '' });
  const [blogLangTab, setBlogLangTab] = useState<'en' | 'hi'>('en');
  const [blogForm, setBlogForm] = useState<BlogItem>({ id: '', title: '', publishDate: '', readTime: '', category: '', content: '', imageUrl: '', seoTitle: '', seoKeywords: '', seoDescription: '', blurb: '', title_hi: '', blurb_hi: '', content_hi: '', publish_target: 'both', language: 'en', customHtml: '' });
  const [blogTargetFilter, setBlogTargetFilter] = useState<'all' | 'english' | 'hindi' | 'both' | 'exam-html'>('all');
  const [caEditionTargetFilter, setCaEditionTargetFilter] = useState<'all' | 'english' | 'hindi' | 'both'>('all');
  const [resourceForm, setResourceForm] = useState<ResourceDownload>({ id: '', title: '', size: '', type: 'PDF', downloadCount: 0, url: '', category: 'Prelims', subcategory: '' });
  const [resourceUploading, setResourceUploading] = useState(false);
  const [courseForm, setCourseForm] = useState<Course>({ id: '', slug: '', title: '', category: 'BPSC Course', description: '', fee: 0, duration: '', schedule: '', isPublished: true, syllabusPdfUrl: '' });
  const [availableExams, setAvailableExams] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [coursePdfUploading, setCoursePdfUploading] = useState(false);

  useEffect(() => {
    db.getExamsHierarchy(true)
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setAvailableExams(list.map((e) => ({ id: e.id, name: e.name, code: e.code || e.name })));
        }
      })
      .catch(() => {});
  }, []);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [bannerUrlInput, setBannerUrlInput] = useState('');
  const [bannerSaveSuccess, setBannerSaveSuccess] = useState(false);
  const [promoUploading, setPromoUploading] = useState(false);
  const [previewPromoModal, setPreviewPromoModal] = useState(false);
  const [promoSaveSuccess, setPromoSaveSuccess] = useState(false);

  const getBackendUrl = () => {
    if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL;
    if (typeof window !== 'undefined') {
      const protocol = window.location.protocol;
      const hostname = window.location.hostname;
      if (protocol === 'https:' || (hostname !== 'localhost' && hostname !== '127.0.0.1')) {
        return '';
      }
      return `http://${hostname}:5000`;
    }
    return 'http://localhost:5000';
  };
  const BACKEND_URL = getBackendUrl();

  const getAdminAuthHeaders = useCallback((): Record<string, string> => {
    const token = typeof window !== 'undefined'
      ? (localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token') || localStorage.getItem('access_token') || 'finalattempt-superadmin-master-access-key-999')
      : 'finalattempt-superadmin-master-access-key-999';
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  }, []);

  const fetchCMSData = useCallback(async () => {
    try {
      const [
        setRes, courseRes, blogRes, resRes, caRes, usersRes, leadsRes, facRes, topRes, dynRes, ytStatus
      ] = await Promise.all([
        fetch(`${BACKEND_URL}/api/settings`).catch(() => null),
        fetch(`${BACKEND_URL}/api/lms/courses?includeUnpublished=true`).catch(() => null),
        fetch(`${BACKEND_URL}/api/blogs`).catch(() => null),
        fetch(`${BACKEND_URL}/api/resources`).catch(() => null),
        fetch(`${BACKEND_URL}/api/current-affairs`).catch(() => null),
        fetch(`${BACKEND_URL}/api/auth/users`, { headers: getAdminAuthHeaders() }).catch(() => null),
        fetch(`${BACKEND_URL}/api/leads`, { headers: getAdminAuthHeaders() }).catch(() => null),
        fetch(`${BACKEND_URL}/api/faculty`).catch(() => null),
        fetch(`${BACKEND_URL}/api/results`).catch(() => null),
        fetch(`${BACKEND_URL}/api/dynamic-current-affairs/editions?includeDrafts=true`).catch(() => null),
        db.getYoutubeSyncStatus().catch(() => null)
      ]);

      if (setRes && setRes.ok) {
        const setJson = await setRes.json().catch(() => null);
        if (setJson) setSettings(prev => ({ ...prev, ...setJson }));
      }
      if (courseRes && courseRes.ok) {
        const cData = await courseRes.json().catch(() => null);
        if (cData && cData.success && Array.isArray(cData.data)) setCoursesList(cData.data);
      }
      if (blogRes && blogRes.ok) {
        const bData = await blogRes.json().catch(() => null);
        if (Array.isArray(bData)) setBlogsList(bData);
        else if (bData && bData.success && Array.isArray(bData.data)) setBlogsList(bData.data);
      }
      if (resRes && resRes.ok) {
        const rData = await resRes.json().catch(() => null);
        if (rData && rData.success && Array.isArray(rData.data)) setResourcesList(rData.data);
      }
      if (caRes && caRes.ok) {
        const caData = await caRes.json().catch(() => null);
        if (caData && caData.success && Array.isArray(caData.data)) setCaList(caData.data);
      }
      if (usersRes && usersRes.ok) {
        const uData = await usersRes.json().catch(() => null);
        if (Array.isArray(uData)) setUsersList(uData);
        else if (uData && uData.success && Array.isArray(uData.data)) setUsersList(uData.data);
      }
      if (leadsRes && leadsRes.ok) {
        const lData = await leadsRes.json().catch(() => null);
        if (Array.isArray(lData)) setLeadsList(lData);
        else if (lData && lData.success && Array.isArray(lData.data)) setLeadsList(lData.data);
      }
      if (facRes && facRes.ok) setFacultyList(await facRes.json().catch(() => []));
      if (topRes && topRes.ok) setToppersList(await topRes.json().catch(() => []));
      if (dynRes && dynRes.ok) {
        const dynData = await dynRes.json().catch(() => null);
        if (Array.isArray(dynData)) {
          setDynamicEditionsList(dynData);
        } else if (dynData && dynData.success && Array.isArray(dynData.data)) {
          setDynamicEditionsList(dynData.data);
        } else {
          setDynamicEditionsList([]);
        }
      }
      if (ytStatus) setYoutubeStatus(ytStatus);

      setBackendOffline(false);
    } catch (err) {
      console.warn('Backend server offline. Running in mock offline mode:', err);
      setBackendOffline(true);
    }
  }, [BACKEND_URL, getAdminAuthHeaders]);

  useEffect(() => {
    queueMicrotask(() => {
      fetchCMSData();
    });
  }, [fetchCMSData]);

  const handleExportBackup = async () => {
    try {
      const data = await db.exportDatabaseBackup();
      if (!data) {
        alert('Failed to export database backup.');
        return;
      }
      const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(data, null, 2))}`;
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', jsonString);
      downloadAnchor.setAttribute('download', `finalattempt_db_backup_${new Date().toISOString().split('T')[0]}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (err: unknown) {
      alert(`Export error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleImportBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!window.confirm(`Are you sure you want to restore database from backup file "${file.name}"? This will restore all CMS records.`)) {
      return;
    }
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text);
        const ok = await db.importDatabaseBackup(parsed);
        if (ok) {
          alert('Database backup restored successfully! Reloading CMS data...');
          fetchCMSData();
        } else {
          alert('Failed to restore backup file.');
        }
      } catch (err: unknown) {
        alert(`Failed to parse backup JSON file: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    reader.readAsText(file);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ok = await db.updateSettings(settings);
      if (ok) {
        alert('About Us page content & site settings saved successfully!');
        fetchCMSData();
      } else {
        alert('Failed to save settings.');
      }
    } catch (err) {
      console.error('Save settings error:', err);
      alert('Network error while saving settings.');
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setBannerUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', body: fd });
        const data = await res.json();
        if (data.success && data.url) {
          uploadedUrls.push(data.url);
        } else {
          alert(`Failed to upload ${file.name}: ${data.error || 'Server error'}`);
        }
      }

      if (uploadedUrls.length > 0) {
        setSettings(prev => {
          const existing = prev.heroImageUrl
            ? prev.heroImageUrl.split(',').map(s => s.trim()).filter(Boolean)
            : [];
          const updated = [...existing, ...uploadedUrls];
          return { ...prev, heroImageUrl: updated.join(', ') };
        });
      }
    } catch (err) {
      console.error('Banner upload error:', err);
      alert('Upload failed. Please check network/backend connection.');
    } finally {
      setBannerUploading(false);
      e.target.value = '';
    }
  };

  const handleAddBannerUrl = () => {
    if (!bannerUrlInput.trim()) return;
    const url = bannerUrlInput.trim();
    setSettings(prev => {
      const existing = prev.heroImageUrl
        ? prev.heroImageUrl.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      if (!existing.includes(url)) {
        existing.push(url);
      }
      return { ...prev, heroImageUrl: existing.join(', ') };
    });
    setBannerUrlInput('');
  };

  const moveBannerSlide = (fromIndex: number, toIndex: number) => {
    const list = settings.heroImageUrl
      ? settings.heroImageUrl.split(',').map(s => s.trim()).filter(Boolean)
      : [];
    if (toIndex < 0 || toIndex >= list.length) return;
    const item = list.splice(fromIndex, 1)[0];
    list.splice(toIndex, 0, item);
    setSettings(prev => ({ ...prev, heroImageUrl: list.join(', ') }));
  };

  const handleQuickSaveBanners = async () => {
    try {
      const ok = await db.updateSettings(settings);
      if (ok) {
        setBannerSaveSuccess(true);
        setTimeout(() => setBannerSaveSuccess(false), 3000);
      } else {
        alert('Failed to save banner settings.');
      }
    } catch (err) {
      console.error('Save banners error:', err);
      alert('Error saving banners.');
    }
  };

  const handlePromoBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPromoUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', body: fd });
      const data = await res.json();
      if (data.success && data.url) {
        let cleanUrl = data.url;
        if (cleanUrl.includes('localhost:5000') || cleanUrl.includes('127.0.0.1:5000')) {
          cleanUrl = cleanUrl.replace(/https?:\/\/(localhost|127\.0\.0\.1):5000/g, '');
        }
        const updatedPromo = {
          enabled: true,
          imageUrl: cleanUrl,
          title: settings.promoBanner?.title || '',
          linkUrl: settings.promoBanner?.linkUrl || '',
          ctaText: settings.promoBanner?.ctaText || 'Check Details',
          displayMode: 'always' as const
        };
        const updatedSettings = {
          ...settings,
          promoBanner: updatedPromo
        };
        setSettings(updatedSettings);
        try {
          await db.updateSettings(updatedSettings);
          setPromoSaveSuccess(true);
          setTimeout(() => setPromoSaveSuccess(false), 3000);
        } catch {}
      } else {
        alert('Upload failed: ' + (data.error || 'Server error'));
      }
    } catch (err) {
      console.error('Promo banner upload error:', err);
      alert('Upload failed. Please check backend connection.');
    } finally {
      setPromoUploading(false);
      e.target.value = '';
    }
  };

  const handleQuickSavePromoBanner = async () => {
    try {
      const ok = await db.updateSettings(settings);
      if (ok) {
        setPromoSaveSuccess(true);
        setTimeout(() => setPromoSaveSuccess(false), 3000);
        alert('Promotional popup banner saved successfully! Refresh the website to see it.');
      } else {
        alert('Failed to save promotional banner settings.');
      }
    } catch (err) {
      console.error('Save promo banner error:', err);
      alert('Error saving promo banner.');
    }
  };

  const handleTriggerYoutubeSync = async () => {
    if (!adminToken) return;
    setSyncingYoutube(true);
    try {
      const res = await db.triggerYoutubeSync(adminToken);
      if (res.success) {
        alert(`YouTube synchronization successful! Synced ${res.syncedCount || 0} videos.`);
        // Reload status
        const ytStatus = await db.getYoutubeSyncStatus();
        if (ytStatus) setYoutubeStatus(ytStatus);
      } else {
        alert('YouTube Sync Failed: ' + (res.error || 'Unknown error'));
      }
    } catch (err: unknown) {
      console.error(err);
      alert('Error triggering YouTube synchronization.');
    } finally {
      setSyncingYoutube(false);
    }
  };

  // Super Admin Student Roll Number Management & Exports
  const [rollPrefix, setRollPrefix] = useState('FA-2026-');
  const [isAssigningRolls, setIsAssigningRolls] = useState(false);

  const handleAutoAssignRollNumbers = async () => {
    if (!confirm(`Are you sure you want to auto-assign sequential institutional roll numbers (prefix: ${rollPrefix}) to all students currently without one?`)) {
      return;
    }
    setIsAssigningRolls(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/auth/users/auto-assign-roll-numbers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ prefix: rollPrefix })
      });
      const data = await res.json();
      if (data.success) {
        alert(`Roll Numbers Assigned! Successfully updated ${data.updatedCount} students.`);
        // Reload users list
        const usersRes = await fetch(`${BACKEND_URL}/api/auth/users`, { headers: getAdminAuthHeaders() });
        const usersData = await usersRes.json();
        if (Array.isArray(usersData)) setUsersList(usersData);
      } else {
        alert(`Failed: ${data.error || 'Server error'}`);
      }
    } catch (err) {
      console.error('Auto assign roll numbers failed:', err);
      alert('Network or server error while assigning roll numbers.');
    } finally {
      setIsAssigningRolls(false);
    }
  };

  const handleExportStudentsCSV = () => {
    const students = usersList.filter(u => u.role === 'student' || !u.role);
    if (students.length === 0) {
      alert('No student records found to export.');
      return;
    }

    const headers = ['Roll Number', 'Full Name', 'Email', 'Mobile', 'Target Exam', 'Enrolled Courses', 'Status', 'Registered Date'];
    const rows = students.map(s => {
      const courses = (s.enrollments || []).map(e => e.courseTitle).join('; ');
      return [
        `"${s.rollNumber || 'Unassigned'}"`,
        `"${(s.fullName || '').replace(/"/g, '""')}"`,
        `"${(s.email || '').replace(/"/g, '""')}"`,
        `"${(s.mobile || '').replace(/"/g, '""')}"`,
        `"${(s.targetExam || 'General BPSC').replace(/"/g, '""')}"`,
        `"${courses.replace(/"/g, '""')}"`,
        `"${s.isActive ? 'Active' : 'Disabled'}"`,
        `"${new Date(s.createdAt).toLocaleDateString('en-IN')}"`
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Final_Attempt_Students_Roster_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const [mediaPickerConfig, setMediaPickerConfig] = useState<{
    isOpen: boolean;
    field: string;
    allowedTypes?: string[];
  }>({ isOpen: false, field: '' });

  const handleSelectMedia = (url: string) => {
    const { field } = mediaPickerConfig;
    if (field === 'heroImageUrl') {
      setSettings(prev => {
        const existing = prev.heroImageUrl ? prev.heroImageUrl.split(',').map(s => s.trim()).filter(Boolean) : [];
        if (!existing.includes(url)) {
          existing.push(url);
        }
        return { ...prev, heroImageUrl: existing.join(', ') };
      });
    } else if (field === 'blogImage') {
      setBlogForm(prev => ({ ...prev, imageUrl: url }));
    } else if (field === 'blogAuthorImage') {
      setBlogForm(prev => ({ ...prev, author_image: url }));
    } else if (field === 'promoBannerImage') {
      setSettings(prev => ({
        ...prev,
        promoBanner: {
          ...(prev.promoBanner || { enabled: true, imageUrl: '' }),
          imageUrl: url
        }
      }));
    }
    setMediaPickerConfig({ isOpen: false, field: '' });
  };

  const handleSaveCA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeModal?.type === 'add') {
      const newItem = { ...caForm, id: `ca-${Date.now()}`, publishDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) };
      setCaList(prev => [...prev, newItem]);
      await fetch(`${BACKEND_URL}/api/current-affairs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(newItem)
      });
    } else {
      const id = caForm.id;
      setCaList(prev => prev.map(c => c.id === id ? caForm : c));
      await fetch(`${BACKEND_URL}/api/current-affairs/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(caForm)
      });
    }
    setActiveModal(null);
  };

  const handleDeleteCA = async (id: string) => {
    if (!window.confirm('Delete this article?')) return;
    setCaList(prev => prev.filter(c => c.id !== id));
    await fetch(`${BACKEND_URL}/api/current-affairs/${id}`, {
      method: 'DELETE',
      headers: { ...getAdminAuthHeaders() }
    });
  };

  // Dynamic Current Affairs handlers
  const handleSaveDynamicEdition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEdition) return;
    if (!editingEdition.publishDate) {
      alert('Date is required.');
      return;
    }

    const ok = await db.saveDynamicCurrentAffairsEdition(editingEdition);
    if (ok) {
      alert('Daily edition saved successfully!');
      setIsEditionModalOpen(false);
      const list = await db.getDynamicCurrentAffairsEditions(true);
      setDynamicEditionsList(list);
    } else {
      alert('Failed to save edition.');
    }
  };

  const handleMoveArticleToDate = async (art: DynamicCurrentAffairArticle, toDate: string) => {
    if (!editingEdition || !toDate || toDate === editingEdition.publishDate) return;
    if (!window.confirm(`Move "${art.title || art.title_hi}" from ${editingEdition.publishDate} to ${toDate}?\n\nIf ${toDate} has no edition yet, one is created.`)) return;
    const ok = await db.saveDynamicCurrentAffairsEdition({
      id: '',
      publishDate: toDate,
      summary: 'Daily Edition',
      publish_target: editingEdition.publish_target || 'both',
      articles: [{ ...art, publishedDate: toDate }],
    });
    if (!ok) {
      alert('Could not move the article (login may have expired). Nothing was changed.');
      return;
    }
    setEditingEdition({ ...editingEdition, articles: (editingEdition.articles || []).filter(a => a.id !== art.id) });
    const list = await db.getDynamicCurrentAffairsEditions(true);
    if (Array.isArray(list)) setDynamicEditionsList(list);
    alert(`Moved to ${toDate}.`);
  };

  const handleGenerateArticleCover = async () => {
    if (!editingArticle) return;
    const title = (editingArticle.title || '').trim() || (editingArticle.title_hi || '').trim();
    if (!title) {
      alert('Write the article title first; the cover is designed around it.');
      return;
    }
    setIsGeneratingCover(true);
    try {
      const res = await db.generateArticleCover({
        title,
        title_hi: (editingArticle.title_hi || '').trim() || undefined,
        category: editingArticle.category,
        date: editingEdition?.publishDate,
        slug: editingArticle.slug,
        imagePrompt: coverIdea.trim() || undefined,
      });
      if (!res.success || !res.html || !res.url) {
        alert(`Cover could not be generated: ${res.error || 'server error'}`);
        return;
      }
      // Replace an earlier generated cover instead of stacking a second one
      const stripOldCover = (html: string) =>
        html.replace(/<div class="image-wrap-container"[^>]*>\s*<img[^>]*ca-cover-[^>]*>(?:\s*<p[^>]*>[\s\S]*?<\/p>)?\s*<\/div>/g, '');
      setEditingArticle({
        ...editingArticle,
        content: res.html + stripOldCover(editingArticle.content || ''),
        content_hi: (res.html_hi || res.html) + stripOldCover(editingArticle.content_hi || ''),
        media: [{ type: 'COVER', url: res.url }],
      });
      if (res.backgroundSource === 'gradient') {
        alert('Cover added with a plain background (no matching photo was found). You can click again to retry.');
      }
    } finally {
      setIsGeneratingCover(false);
    }
  };

  const handleDeleteDynamicEdition = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this Daily Edition and all its aggregated articles?')) return;
    const ok = await db.deleteDynamicCurrentAffairsEdition(id);
    if (ok) {
      setDynamicEditionsList(prev => prev.filter(e => e.id !== id));
    } else {
      alert('Failed to delete edition.');
    }
  };

  const handleAddArticleToEdition = (category: 'NATIONAL' | 'INTERNATIONAL' | 'BIHAR' | 'ARUNACHAL' | 'UP' | 'EDITORIAL' | 'PLACES_IN_NEWS') => {
    if (!editingEdition) return;
    setActiveArticleCategory(category);
    setEditingArticle({
      id: '',
      slug: '',
      title: '',
      summary: '',
      category,
      publishStatus: 'PUBLISHED',
      publishedDate: editingEdition.publishDate || '',
      readingTime: '5 min read',
      importance: 'MEDIUM',
      content: '',
      publish_target: (editingEdition.publish_target || 'both') as 'english' | 'hindi' | 'both',
      language: 'en',
      title_hi: '',
      summary_hi: '',
      content_hi: '',
      whyInNews: '',
      context: '',
      background: '',
      keyHighlights: '',
      importantFacts: '',
      examRelevance: '',
      previousContext: '',
      wayForward: '',
      keyTakeaways: '',
      seo: { canonicalUrl: '', seoTitle: '', seoDescription: '', seoKeywords: '' },
      subjects: [],
      exams: [],
      tags: [],
      media: []
    });
    setIsArticleModalOpen(true);
  };

  const handleSaveArticleToEdition = async () => {
    if (!editingEdition || !editingArticle) return;
    
    // Resolve effective Title and Summary across English and Hindi inputs
    const effectiveTitle = (editingArticle.title || '').trim() || (editingArticle.title_hi || '').trim();
    const effectiveSummary = (editingArticle.summary || '').trim() || (editingArticle.summary_hi || '').trim();

    if (!effectiveTitle) {
      alert('Article Title (English or Hindi) is required.');
      return;
    }
    if (!effectiveSummary) {
      alert('Article Summary / Blurb (English or Hindi) is required.');
      return;
    }

    const articles = [...(editingEdition.articles || [])];
    const artIdx = articles.findIndex(a => a.id === editingArticle.id && editingArticle.id !== '');

    const generateUnicodeSlug = (text: string) => {
      return (text || '')
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
    };

    const slugifiedTitle = generateUnicodeSlug(editingArticle.title || '') || generateUnicodeSlug(editingArticle.title_hi || '') || `article-${Date.now()}`;
    const publishedDate = editingEdition.publishDate || new Date().toISOString().split('T')[0];
    const category = editingArticle.category || 'NATIONAL';

    // If user provided a custom slug, clean it; otherwise use the clean title-only slug (no date or category prefix)
    let userSlug = (editingArticle.slug || '').trim();
    // Strip legacy prefixed dates/categories like "2026-08-11-national-"
    if (userSlug.startsWith(`${publishedDate}-`)) {
      userSlug = userSlug.replace(new RegExp(`^${publishedDate}-[a-z0-9]+-`), '');
    }
    const finalSlug = userSlug ? generateUnicodeSlug(userSlug) : slugifiedTitle;

    const parseCsv = (val: string | string[] | undefined) => {
      if (Array.isArray(val)) return val;
      if (typeof val === 'string') return val.split(',').map(s => s.trim()).filter(Boolean);
      return [];
    };

    // 💡 AUTO-POPULATE METADATA IF NOT TYPED MANUALLY
    let subjects = parseCsv(editingArticle.subjects);
    if (subjects.length === 0) {
      if (category === 'NATIONAL') subjects = ['National Polity & Governance', 'Economy & Development', 'General Studies'];
      else if (category === 'INTERNATIONAL') subjects = ['International Relations', 'Global Diplomacy', 'General Studies'];
      else if (category === 'BIHAR') subjects = ['Bihar State Current Affairs', 'Bihar Economy & Governance', 'BPSC General Studies'];
      else if (category === 'ARUNACHAL') subjects = ['Arunachal Pradesh State Affairs', 'Northeast Development', 'State PCS'];
      else if (category === 'UP') subjects = ['Uttar Pradesh State Affairs', 'UP Economy & Governance', 'UPPSC General Studies'];
      else if (category === 'EDITORIAL') subjects = ['Editorial Analysis', 'Mains Answer Writing', 'General Studies'];
      else if (category === 'PLACES_IN_NEWS') subjects = ['Places in News', 'Geography & Mapping', 'International Relations'];
      else subjects = ['General Studies', 'Polity & Economy'];
    }

    let exams = parseCsv(editingArticle.exams);
    if (exams.length === 0) {
      exams = ['BPSC', 'UPSC CSE', 'State PCS'];
    }

    // 🏷️ Intelligent Automated Tags: Suggest & extract keywords from content if not explicitly provided
    const tags = resolveAutoTags(editingArticle.tags);

    // 💡 AUTO-POPULATE SEO PARAMETERS IF NOT TYPED MANUALLY
    const stripHtml = (html: string) => (html || '').replace(/<[^>]*>?/gm, '').replace(/\s+/g, ' ').trim();
    const seoTitle = (editingArticle.seo?.seoTitle || '').trim() || `${effectiveTitle} | Final Attempt`;
    const canonicalUrl = (editingArticle.seo?.canonicalUrl || '').trim() || `https://finalattemptias.com/current-affairs/daily/${publishedDate}/${category.toLowerCase()}/${finalSlug}`;
    const seoKeywords = (editingArticle.seo?.seoKeywords || '').trim() || Array.from(new Set([effectiveTitle, category, ...subjects, ...exams, ...tags])).join(', ');
    const seoDescription = (editingArticle.seo?.seoDescription || '').trim() || (effectiveSummary || stripHtml(editingArticle.content || '')).slice(0, 155);

    const target = editingArticle.publish_target || 'both';
    const finalTitle = (editingArticle.title || '').trim() || (target === 'english' ? effectiveTitle : '');
    const finalTitleHi = (editingArticle.title_hi || '').trim() || (target === 'hindi' ? effectiveTitle : '');
    const finalSummary = (editingArticle.summary || '').trim() || (target === 'english' ? effectiveSummary : '');
    const finalSummaryHi = (editingArticle.summary_hi || '').trim() || (target === 'hindi' ? effectiveSummary : '');

    const nextArt = {
      ...editingArticle,
      title: finalTitle || effectiveTitle,
      summary: finalSummary || effectiveSummary,
      title_hi: finalTitleHi,
      summary_hi: finalSummaryHi,
      id: editingArticle.id || `art-${Date.now()}`,
      slug: finalSlug,
      publishedDate,
      subjects,
      exams,
      tags,
      seo: {
        seoTitle,
        canonicalUrl,
        seoKeywords,
        seoDescription
      }
    } as DynamicCurrentAffairArticle;

    if (artIdx >= 0) {
      articles[artIdx] = nextArt;
    } else {
      articles.push(nextArt);
    }

    const updatedEdition = { ...editingEdition, articles };
    setEditingEdition(updatedEdition);

    // Persist straight away: previously the article only lived in this modal's state until
    // "Save Edition" was pressed, so closing the edition modal silently lost it.
    if (!updatedEdition.publishDate) {
      setIsArticleModalOpen(false);
      return;
    }
    const ok = await db.saveDynamicCurrentAffairsEdition(updatedEdition);
    setIsArticleModalOpen(false);
    if (!ok) {
      alert('Article could not be saved to the server (login may have expired). It is still in this edition form — please log in again and press Save Edition.');
      return;
    }
    const list = await db.getDynamicCurrentAffairsEditions(true);
    if (Array.isArray(list)) setDynamicEditionsList(list);
  };

  const handleDeleteArticleFromEdition = async (artId: string) => {
    if (!editingEdition) return;
    if (!window.confirm('Delete this article completely from this edition?')) return;
    
    // 1. Immediately delete from database/backend if it's already an existing saved article
    if (artId && !artId.startsWith('temp-')) {
      try {
        await db.deleteDynamicCurrentAffairsArticle(artId);
      } catch (err) {
        console.error('Failed to delete article directly from server:', err);
      }
    }

    // 2. Remove from currently open edition modal state
    const updatedArticles = (editingEdition.articles || []).filter(a => a.id !== artId);
    const updatedEdition = {
      ...editingEdition,
      articles: updatedArticles
    };
    setEditingEdition(updatedEdition);

    // 3. If the edition already has an ID, auto-save the updated edition so it never reappears on reload
    if (editingEdition.id) {
      try {
        await db.saveDynamicCurrentAffairsEdition(updatedEdition);
        // Refresh editions list in parent view
        const list = await db.getDynamicCurrentAffairsEditions(true);
        if (list && Array.isArray(list)) {
          setDynamicEditionsList(list);
        }
      } catch (saveErr) {
        console.error('Failed to sync updated edition after article deletion:', saveErr);
      }
    }
  };

  // Aggregation Actions
  const handlePreviewWeekly = async () => {
    setAggregationMsg(null);
    try {
      const res = await db.previewCombineWeekly(weeklyFromDate, weeklyToDate);
      if (res && res.success && res.data) {
        setAggregationPreview(res.data);
        setIsPreviewModalOpen(true);
      } else {
        setAggregationMsg({ type: 'error', text: res?.error || 'Failed generating weekly preview.' });
      }
    } catch (err: unknown) {
      setAggregationMsg({ type: 'error', text: err instanceof Error ? err.message : 'Preview failed.' });
    }
  };

  const handleExecuteWeekly = async () => {
    setAggregationExecuting(true);
    setAggregationMsg(null);
    try {
      const res = await db.combineWeekly(weeklyFromDate, weeklyToDate);
      if (res && res.success) {
        setAggregationMsg({ type: 'success', text: `Weekly Current Affairs (${weeklyFromDate} – ${weeklyToDate}) combined successfully! ${res.data?.isUpdate ? '(Updated existing compilation)' : '(Created new compilation)'}` });
        setIsPreviewModalOpen(false);
      } else {
        setAggregationMsg({ type: 'error', text: res?.error || 'Failed combining weekly current affairs.' });
      }
    } catch (err: unknown) {
      setAggregationMsg({ type: 'error', text: err instanceof Error ? err.message : 'Weekly aggregation failed.' });
    } finally {
      setAggregationExecuting(false);
    }
  };

  const handlePreviewMonthly = async () => {
    setAggregationMsg(null);
    try {
      const res = await db.previewCombineMonthly(monthlyYear, monthlyMonth);
      if (res && res.success && res.data) {
        setAggregationPreview(res.data);
        setIsPreviewModalOpen(true);
      } else {
        setAggregationMsg({ type: 'error', text: res?.error || 'Failed generating monthly preview.' });
      }
    } catch (err: unknown) {
      setAggregationMsg({ type: 'error', text: err instanceof Error ? err.message : 'Preview failed.' });
    }
  };

  const handleExecuteMonthly = async () => {
    setAggregationExecuting(true);
    setAggregationMsg(null);
    try {
      const res = await db.combineMonthly(monthlyYear, monthlyMonth);
      if (res && res.success) {
        setAggregationMsg({ type: 'success', text: `Monthly Current Affairs for ${monthlyYear}-${monthlyMonth} combined successfully! ${res.data?.isUpdate ? '(Updated existing compilation)' : '(Created new compilation)'}` });
        setIsPreviewModalOpen(false);
      } else {
        setAggregationMsg({ type: 'error', text: res?.error || 'Failed combining monthly current affairs.' });
      }
    } catch (err: unknown) {
      setAggregationMsg({ type: 'error', text: err instanceof Error ? err.message : 'Monthly aggregation failed.' });
    } finally {
      setAggregationExecuting(false);
    }
  };

  const handlePreviewYearly = async () => {
    setAggregationMsg(null);
    try {
      const res = await db.previewCombineYearly(yearlyYear);
      if (res && res.success && res.data) {
        setAggregationPreview(res.data);
        setIsPreviewModalOpen(true);
      } else {
        setAggregationMsg({ type: 'error', text: res?.error || 'Failed generating yearly preview.' });
      }
    } catch (err: unknown) {
      setAggregationMsg({ type: 'error', text: err instanceof Error ? err.message : 'Preview failed.' });
    }
  };

  const handleExecuteYearly = async () => {
    setAggregationExecuting(true);
    setAggregationMsg(null);
    try {
      const res = await db.combineYearly(yearlyYear, yearlyCombineAvailableOnly);
      if (res && res.success) {
        setAggregationMsg({ type: 'success', text: `Yearly Current Affairs Review for ${yearlyYear} combined successfully! ${res.data?.isUpdate ? '(Updated existing compilation)' : '(Created new compilation)'}` });
        setIsPreviewModalOpen(false);
      } else {
        setAggregationMsg({ type: 'error', text: res?.error || 'Failed combining yearly current affairs.' });
      }
    } catch (err: unknown) {
      setAggregationMsg({ type: 'error', text: err instanceof Error ? err.message : 'Yearly aggregation failed.' });
    } finally {
      setAggregationExecuting(false);
    }
  };

  const handleSaveBlog = async (e: React.FormEvent) => {
    e.preventDefault();

    const stripHtml = (html: string) => (html || '').replace(/<[^>]*>?/gm, '').replace(/\s+/g, ' ').trim();
    
    // Unicode-aware slugification that supports Hindi, Devanagari, English and numbers
    const generateUnicodeSlug = (text: string) => {
      return (text || '')
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
    };

    const slugifiedTitle = generateUnicodeSlug(blogForm.title) || generateUnicodeSlug(blogForm.title_hi || '') || generateUnicodeSlug(blogForm.category || '');
    const userSlug = (blogForm.slug || '').trim();
    // Do not retain legacy generic blog-XXXX slugs if title is available
    const isGenericSlug = userSlug.startsWith('blog-') && /\d+$/.test(userSlug);
    const finalSlug = (userSlug && !isGenericSlug) ? generateUnicodeSlug(userSlug) : (slugifiedTitle || `article-${Date.now()}`);

    const blogTitle = blogForm.title || blogForm.title_hi || '';
    const blogTags = resolveAutoTags(blogForm.tags);

    const autoSeoTitle = (blogForm.seoTitle || '').trim() || `${blogForm.title || blogForm.title_hi || 'Blog Post'} | Final Attempt`;
    const autoSeoDesc = (blogForm.seoDescription || '').trim() || (blogForm.blurb || blogForm.blurb_hi || stripHtml(blogForm.content || blogForm.content_hi || '')).slice(0, 155);
    const autoSeoKeywords = (blogForm.seoKeywords || '').trim() || Array.from(new Set([blogTitle, blogForm.category || 'Strategy', ...blogTags, 'BPSC Prelims', 'BPSC Mains', 'Final Attempt'])).join(', ');

    const target = blogForm.publish_target || blogForm.publishTarget || 'both';
    const hasText = (v?: string) => Boolean(stripHtml(v || ''));
    const enReady = hasText(blogForm.title) && hasText(blogForm.content);
    const hiReady = hasText(blogForm.title_hi) && hasText(blogForm.content_hi);
    if (target !== 'hindi' && !enReady) {
      setBlogLangTab('en');
      alert('English title aur content bhariye (ya "Show On" ko Hindi only kijiye).');
      return;
    }
    if (target !== 'english' && !hiReady) {
      setBlogLangTab('hi');
      alert('Hindi (हिंदी) title aur content bhariye (ya "Show On" ko English only kijiye).');
      return;
    }

    const preparedBlog = {
      ...blogForm,
      // DB needs a title; a Hindi-only post keeps its Hindi title there too
      title: (blogForm.title || '').trim() || (blogForm.title_hi || '').trim(),
      content: target === 'hindi' && !hasText(blogForm.content) ? (blogForm.content_hi || '') : blogForm.content,
      publish_target: target,
      language: enReady && hiReady ? 'bilingual' : (hiReady ? 'hi' : 'en'),
      slug: finalSlug,
      tags: blogTags,
      author_name: (blogForm.author_name || blogForm.author || 'Final Attempt Team').trim(),
      author_image: (blogForm.author_image || blogForm.authorImage || '').trim(),
      seoTitle: autoSeoTitle,
      seoDescription: autoSeoDesc,
      seoKeywords: autoSeoKeywords,
      canonicalUrl: `https://finalattemptias.com/blog/${finalSlug}`
    };

    if (activeModal?.type === 'add') {
      const newItem = { ...preparedBlog, id: `blog-${Date.now()}`, publishDate: blogForm.publishDate || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) };
      setBlogsList(prev => [newItem, ...prev]);
      await fetch(`${BACKEND_URL}/api/blogs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(newItem)
      });
    } else {
      const id = preparedBlog.id;
      setBlogsList(prev => prev.map(b => b.id === id ? preparedBlog : b));
      await fetch(`${BACKEND_URL}/api/blogs/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(preparedBlog)
      });
    }
    setActiveModal(null);
  };

  const handleDeleteBlog = async (id: string) => {
    if (!window.confirm('Delete this blog post?')) return;
    setBlogsList(prev => prev.filter(b => b.id !== id));
    await fetch(`${BACKEND_URL}/api/blogs/${id}`, {
      method: 'DELETE',
      headers: { ...getAdminAuthHeaders() }
    });
  };

  const handleSaveResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeModal?.type === 'add') {
      const newItem = { ...resourceForm, id: `res-${Date.now()}`, downloadCount: 0 };
      setResourcesList(prev => [...prev, newItem]);
      await fetch(`${BACKEND_URL}/api/resources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(newItem)
      });
    } else {
      const id = resourceForm.id;
      setResourcesList(prev => prev.map(r => r.id === id ? resourceForm : r));
      await fetch(`${BACKEND_URL}/api/resources/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(resourceForm)
      });
    }
    setActiveModal(null);
  };

  const handleDeleteResource = async (id: string) => {
    setResourcesList(prev => prev.filter(r => r.id !== id));
    await fetch(`${BACKEND_URL}/api/resources/${id}`, {
      method: 'DELETE',
      headers: { ...getAdminAuthHeaders() }
    });
  };

  if (!isMounted) {
    return <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950 text-slate-400 text-xs font-bold">Loading...</div>;
  }

  if (!adminToken) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'linear-gradient(135deg, #020617 0%, #0F172A 100%)' }}>
        <form onSubmit={handleAdminLogin} className="w-full max-w-sm bg-slate-900/80 backdrop-blur-md border border-white/10 p-8 space-y-6 shadow-2xl rounded-3xl">
          <div className="space-y-1">
            <h1 className="text-xl font-heading font-extrabold tracking-tight text-white">Final Attempt </h1>
            <p className="text-xs text-slate-400">Administration Console Sign-In</p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Email Address</label>
              <input
                type="email"
                required
                placeholder="admin@finalattempt.com"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                className="w-full px-4 py-3 bg-slate-800/60 border border-slate-700/60 text-white placeholder:text-slate-600 text-xs rounded-2xl outline-none focus:border-amber-500/50 transition-colors"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Password</label>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                className="w-full px-4 py-3 bg-slate-800/60 border border-slate-700/60 text-white placeholder:text-slate-600 text-xs rounded-2xl outline-none focus:border-amber-500/50 transition-colors"
              />
            </div>
          </div>

          {authError && <p className="text-xs text-red-400 font-semibold">{authError}</p>}

          <button
            type="submit"
            className="w-full py-3 text-white transition-all font-bold text-xs rounded-2xl shadow-lg hover:-translate-y-0.5"
            style={{ background: 'linear-gradient(135deg, #D97706 0%, #F59E0B 100%)', boxShadow: '0 4px 24px rgba(217,119,6,0.25)' }}
          >
            Authenticate
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-[var(--text-color)] font-body flex flex-col lg:flex-row bg-[var(--bg-color)] transition-colors duration-200">
      {/* SIDEBAR PANEL */}
      <aside className={`w-full ${isSidebarCollapsed ? 'lg:w-20' : 'lg:w-64'} lg:h-screen lg:sticky lg:top-0 border-b lg:border-b-0 lg:border-r flex flex-col justify-between shrink-0 bg-[var(--card-bg)] border-[var(--card-border)] z-40 transition-all duration-300 ${isSidebarOpen ? 'block' : 'hidden lg:flex'}`}>
        <div className={`${isSidebarCollapsed ? 'p-3' : 'p-6'} space-y-6 overflow-y-auto max-h-screen`}>
          <div className={`flex items-center ${isSidebarCollapsed ? 'flex-col gap-3 justify-center' : 'justify-between'}`}>
            {!isSidebarCollapsed ? (
              <div className="flex flex-col gap-1 overflow-hidden">
                <div className="relative w-36 h-10 shrink-0">
                  <Image src="/darklogofull.png" alt="Final Attempt" fill sizes="144px" className="object-contain logo-light" />
                  <Image src="/lightlogofull.png" alt="Final Attempt" fill sizes="144px" className="object-contain logo-dark" />
                </div>
              </div>
            ) : (
              <div className="relative w-9 h-9 flex items-center justify-center shrink-0" title="Final Attempt Admin">
                <Image src="/favicon.png" alt="Final Attempt" fill sizes="36px" className="object-contain rounded-full shadow-xs" />
              </div>
            )}

            {/* Desktop Collapse / Expand Toggle Button on Sidebar Header */}
            <button
              onClick={toggleSidebarCollapse}
              className="hidden lg:flex p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-amber-500 hover:text-slate-950 transition-all text-slate-600 dark:text-slate-300 cursor-pointer shadow-2xs items-center justify-center"
              title={isSidebarCollapsed ? 'Expand Sidebar (Show Labels)' : 'Collapse Sidebar to Icons Only'}
              aria-label={isSidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            >
              {isSidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>

            {/* Mobile Close Button */}
            <button
              onClick={() => setIsSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white"
              aria-label="Close Sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex flex-col gap-4">
            {[
              {
                category: 'Operations & CRM',
                items: [
                  { id: 'Dashboard', icon: LayoutDashboard },
                  { id: 'Books & Publications', icon: BookOpen },
                  { id: 'Offers & Notifications', icon: Bell },
                  { id: 'Student Chats', icon: MessageSquare },
                  { id: 'Leads', icon: MessageSquare },
                  { id: 'Users', icon: Users },
                ]
              },
              {
                category: 'LMS & Academics',
                items: [
                  { id: 'Courses', icon: BookOpen },
                  { id: 'Test Series', icon: FileText },
                  { id: 'Daily Quiz', icon: Flame },
                  { id: 'Mains Evaluation', icon: Award },
                  { id: 'Exams & Syllabus', icon: Layers },
                ]
              },
              {
                category: 'Content & Downloads',
                items: [
                  ...(settings.featureFlags?.currentAffairsFilters !== false ? [{ id: 'Current Affairs', icon: FileText }] : []),
                  { id: 'NCERT', icon: BookOpen },
                  { id: 'PYQ', icon: Layers },
                  { id: 'Rapid Revision', label: 'Rapid Revision (RRM)', icon: Zap },
                  { id: 'Toppers Copies', icon: FolderOpen },
                  { id: 'Value Addition', icon: FileText },
                  { id: 'Useful Documents', icon: Sparkles },
                  { id: 'Blogs', icon: Bookmark },
                  { id: 'Paper Results', label: 'UPPCS Paper Results', icon: Award },
                ]
              },
              {
                category: 'Website & System',
                items: [
                  { id: 'System Rules', label: 'System Rules & Controls', icon: Sliders },
                  { id: 'Home', icon: Sun },
                  { id: 'About', icon: FileText },
                  { id: 'Contact', icon: MessageSquare },
                  { id: 'Media Library', icon: FolderOpen },
                  ...(isSuperAdmin ? [{ id: 'Super Admin Console', icon: Award }] : [])
                ]
              }
            ]
            .map((section) => {
              // RBAC: Granular Sub-Admin Filter
              const filteredItems = section.items.filter((tab) => {
                if (isSuperAdmin || adminRole === 'superadmin' || adminRole === 'admin') return true;
                if (adminRole === 'evaluator') {
                  return tab.id === 'Mains Evaluation' || tab.id === 'Dashboard';
                }
                if (adminRole === 'content_manager') {
                  return [
                    'Dashboard', 'Current Affairs', 'NCERT', 'PYQ', 'Rapid Revision', 'Quick Revision', 'Toppers Copies',
                    'Value Addition', 'Useful Documents', 'Blogs', 'Daily Quiz', 'Exams & Syllabus'
                  ].includes(tab.id);
                }
                if (adminRole === 'counselor') {
                  return ['Dashboard', 'Leads', 'Student Chats', 'Book Orders', 'Offers & Notifications'].includes(tab.id);
                }
                return true;
              });

              if (filteredItems.length === 0) return null;

              return (
              <div key={section.category} className="space-y-1">
                {!isSidebarCollapsed && (
                  <p className="px-3 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {section.category}
                  </p>
                )}
                <div className="flex flex-col gap-1">
                  {filteredItems.map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as AdminTab)}
                      title={tab.id}
                      className={`flex items-center text-xs font-bold transition-all rounded-2xl border ${
                        isSidebarCollapsed ? 'justify-center p-3 w-full' : 'gap-3 px-4 py-2.5 text-left w-full'
                      } ${activeTab === tab.id
                        ? 'text-white border-blue-600 shadow-md'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-blue-600/10 hover:text-blue-600 dark:hover:text-blue-400 border-transparent'
                        }`}
                      style={activeTab === tab.id ? { background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 100%)', borderColor: '#1E3A8A' } : {}}
                    >
                      <tab.icon className="w-4 h-4 shrink-0" />
                      {!isSidebarCollapsed && <span className="truncate">{(tab as { label?: string; id: string }).label || tab.id}</span>}
                    </button>
                  ))}
                </div>
              </div>
            );
            })}
          </nav>
        </div>

        <div className={`border-t ${isSidebarCollapsed ? 'p-3' : 'p-6'}`} style={{ borderColor: 'rgba(30,58,138,0.15)' }}>
          <button
            onClick={handleAdminLogout}
            title="Logout"
            className={`text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 flex items-center transition-all cursor-pointer ${
              isSidebarCollapsed ? 'justify-center w-full p-2' : 'gap-2 text-left'
            }`}
          >
            <LogOut className="w-4 h-4 text-red-500 shrink-0" />
            {!isSidebarCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* MAIN MAIN PANEL */}
      <main className="flex-grow p-6 sm:p-10 space-y-8 overflow-y-auto max-h-screen relative">
        {/* TOP STATUS */}
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
          <div className="flex items-center gap-3">
            {/* Mobile Sidebar Open Toggle */}
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
              aria-label="Open Sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold uppercase tracking-wider">CMS Console</span>
              <h2 className="text-2xl font-heading font-extrabold text-slate-900 dark:text-white mt-0.5">{activeTab} Editor</h2>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Feature Connected Page Dropdown */}
            <div className="flex items-center gap-2 bg-[var(--card-bg)] border border-[var(--card-border)] px-3 py-1.5 rounded-2xl shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Connected Page(s):</span>
              <select
                onChange={(e) => {
                  const targetTab = e.target.value as AdminTab;
                  if (targetTab && (targetTab as string) !== 'NONE') {
                    setActiveTab(targetTab);
                  }
                }}
                className="bg-transparent text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                {activeTab === 'Home' && (
                  <>
                    <option value="Home">📍 Home Page (/) - Connected</option>
                    <option value="About">→ About Page (/about)</option>
                    <option value="Contact">→ Contact Page (/contact)</option>
                  </>
                )}
                {activeTab === 'About' && (
                  <>
                    <option value="About">📍 About Page (/about) - Connected</option>
                    <option value="Home">→ Home Page (/)</option>
                  </>
                )}
                {activeTab === 'Contact' && (
                  <>
                    <option value="Contact">📍 Contact Page (/contact) - Connected</option>
                    <option value="Home">→ Home Page (/)</option>
                  </>
                )}
                {(activeTab as string) === 'Download Hub' && (
                  <>
                    <option value="Rapid Revision">→ Rapid Revision Material (RRM) (/downloads/rapid-revision)</option>
                    <option value="PYQ">→ PYQ Vault (/downloads/pyq)</option>
                    <option value="NCERT">→ NCERT Books (/downloads/ncert)</option>
                    <option value="Publications">→ Final Attempt Publications (/downloads/fa-publication)</option>
                    <option value="Useful Documents">→ Useful Documents (/downloads/useful-documents)</option>
                    <option value="Value Addition">→ Value Added Materials (/downloads/value-added-mains)</option>
                    <option value="Toppers Copies">→ Toppers Copies (/downloads/toppers-copies)</option>
                  </>
                )}
                {activeTab === 'PYQ' && (
                  <>
                    <option value="PYQ">📍 PYQ Page (/downloads/pyq) - Connected</option>
                  </>
                )}
                {activeTab === 'NCERT' && (
                  <>
                    <option value="NCERT">📍 NCERT Books (/downloads/ncert) - Connected</option>
                  </>
                )}
                {activeTab === 'Publications' && (
                  <>
                    <option value="Publications">📍 Final Attempt Publications (/downloads/fa-publication) - Connected</option>
                  </>
                )}
                {activeTab === 'Useful Documents' && (
                  <>
                    <option value="Useful Documents">📍 Useful Documents (/downloads/useful-documents) - Connected</option>
                  </>
                )}
                {(activeTab === 'Rapid Revision' || activeTab === 'Quick Revision') && (
                  <>
                    <option value="Rapid Revision">📍 Rapid Revision Material (RRM) (/downloads/rapid-revision) - Connected</option>
                    <option value="NCERT">→ NCERT Books (/downloads/ncert)</option>
                    <option value="PYQ">→ PYQ Vault (/downloads/pyq)</option>
                    <option value="Publications">→ Final Attempt Publications</option>
                  </>
                )}
                {activeTab === 'Value Addition' && (
                  <>
                    <option value="Value Addition">📍 Value Added Materials (/downloads/value-added-mains) - Connected</option>
                  </>
                )}
                {activeTab === 'Toppers Copies' && (
                  <>
                    <option value="Toppers Copies">📍 Toppers Copies (/downloads/toppers-copies) - Connected</option>
                  </>
                )}
                {activeTab === 'Blogs' && (
                  <>
                    <option value="Blogs">📍 Blogs & News Page (/blog) - Connected</option>
                  </>
                )}
                {!['Home', 'About', 'Contact', 'Download Hub', 'PYQ', 'NCERT', 'Publications', 'Rapid Revision', 'Value Addition', 'Toppers Copies', 'Quick Revision', 'Useful Documents', 'Blogs'].includes(activeTab) && (
                  <option value="NONE">Not connected to any page</option>
                )}
              </select>
            </div>

            {/* Global Admin Language Switcher */}
            <div className="flex items-center gap-1 bg-[var(--card-bg)] border border-[var(--card-border)] p-1 rounded-2xl shadow-xs">
              <button
                type="button"
                onClick={() => setLocale('en')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  locale === 'en'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[var(--text-color)]'
                }`}
                title="Switch Portal to English"
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale('hi')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  locale === 'hi'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[var(--text-color)]'
                }`}
                title="Switch Portal to Hindi (हिन्दी)"
              >
                HI
              </button>
            </div>

            <button 
              onClick={toggleTheme}
              className="p-2.5 bg-[var(--card-bg)] border border-[var(--card-border)] hover:bg-slate-100 dark:hover:bg-white/[0.04] transition-colors rounded-2xl shadow-sm text-slate-700 dark:text-slate-350 cursor-pointer"
              aria-label="Toggle Theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-slate-500" />}
            </button>
            <button
              onClick={fetchCMSData}
              className="p-2.5 bg-[var(--card-bg)] border border-[var(--card-border)] hover:bg-slate-100 dark:hover:bg-white/[0.04] transition-colors rounded-2xl shadow-sm text-slate-700 dark:text-slate-350 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            {backendOffline && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-500/10 border border-amber-500/20 text-amber-600 text-xs font-bold rounded-2xl">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Offline Fallback</span>
              </div>
            )}
          </div>
        </div>

        {/* TAB: BOOKS & PUBLICATIONS (CONSOLIDATED) */}
        {(activeTab === 'Books & Publications' || activeTab === 'Book Orders' || activeTab === 'Publications') && (
          <div className="space-y-6">
            {/* Sub-tab Navigation */}
            <div className="flex bg-slate-100 dark:bg-slate-900/60 p-1 border border-slate-200 dark:border-white/10 rounded-2xl w-fit text-xs font-bold text-slate-600 dark:text-slate-300">
              <button
                type="button"
                onClick={() => setBooksSubTab('orders')}
                className={`px-5 py-2.5 rounded-xl cursor-pointer transition-all flex items-center gap-2 ${
                  booksSubTab === 'orders' ? 'bg-blue-600 text-white shadow-xs' : 'hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Truck className="w-4 h-4" />
                <span>Orders & Logistics</span>
              </button>
              <button
                type="button"
                onClick={() => setBooksSubTab('publications')}
                className={`px-5 py-2.5 rounded-xl cursor-pointer transition-all flex items-center gap-2 ${
                  booksSubTab === 'publications' ? 'bg-blue-600 text-white shadow-xs' : 'hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>Publications & Books Catalog</span>
              </button>
            </div>

            {booksSubTab === 'orders' ? (
              <BookOrdersCMS />
            ) : (
              <NcertStyleResourceCMS
                pageSlug="fa-publication"
                pageTitle="Final Attempt Publication"
                portalCategoryLabel="Publications Console"
                portalDescription="Upload & manage downloadable publications, yearbooks, handbooks & model answers."
                themeColor="purple"
                typeOptions={['BPSC', 'Arunachal PCS (APPSC)', 'Arunachal Pradesh Staff Selection Board (APSSB)', 'Books', 'Yearbooks']}
              />
            )}
          </div>
        )}

        {/* TAB: STUDENT CHATS */}
        {activeTab === 'Student Chats' && (
          <AdminChatPanel adminToken={adminToken || ''} />
        )}

        {/* TAB: OFFERS & MOBILE NOTIFICATIONS */}
        {activeTab === 'Offers & Notifications' && (
          <OffersAndNotificationsCMS />
        )}

        {/* TAB 1: DASHBOARD */}
        {activeTab === 'Dashboard' && (
          <div className="space-y-8">
            {/* Master Persistence & Backup Action Card */}
            <div className="p-6 bg-gradient-to-r from-slate-900 via-slate-950 to-amber-950 border border-amber-500/30 text-white rounded-3xl shadow-xl space-y-4">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
                    <h3 className="font-extrabold text-base text-white">Master Database & Data Backup Manager</h3>
                  </div>
                  <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                    All additions, edits, and deletions persist automatically on system storage across builds. You can also download a 1-click snapshot backup of your entire site data anytime, or restore from a previous JSON backup file.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                  <button
                    onClick={handleExportBackup}
                    className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-2xl shadow-lg transition-all"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export Database Backup (.json)</span>
                  </button>

                  <label className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-bold text-xs rounded-2xl cursor-pointer transition-all">
                    <FolderOpen className="w-4 h-4 text-amber-400" />
                    <span>Restore Backup (.json)</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportBackup}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Urgent Operational Action Queue Center */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <h3 className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider">
                    Operational Action Center (Live Tasks)
                  </h3>
                </div>
                <span className="text-[11px] font-bold text-slate-500">Auto-synced</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* 1. Pending Mains Copies */}
                <div 
                  onClick={() => setActiveTab('Mains Evaluation')}
                  className="group p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl hover:border-blue-500 hover:shadow-md transition-all cursor-pointer flex items-start justify-between"
                >
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 px-2 py-0.5 rounded-md">
                      Mains Evaluator
                    </span>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 transition-colors">
                      Mains Copies Queue
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Review student answer sheets & publish scores</p>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4" />
                  </div>
                </div>

                {/* 2. Unread Student Doubts */}
                <div 
                  onClick={() => setActiveTab('Student Chats')}
                  className="group p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl hover:border-blue-500 hover:shadow-md transition-all cursor-pointer flex items-start justify-between"
                >
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 rounded-md">
                      Faculty Desk
                    </span>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 transition-colors">
                      Student Doubts & Chats
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Direct mentorship replies and query resolution</p>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4" />
                  </div>
                </div>

                {/* 3. Book Dispatch */}
                <div 
                  onClick={() => setActiveTab('Book Orders')}
                  className="group p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl hover:border-blue-500 hover:shadow-md transition-all cursor-pointer flex items-start justify-between"
                >
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded-md">
                      Store Logistics
                    </span>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 transition-colors">
                      Book Orders & Shipments
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Process shipping addresses & tracking IDs</p>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4" />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { label: 'Registered Users', value: usersList.length.toString(), desc: 'Active student & faculty accounts', icon: Users, color: 'text-blue-600' },
                { label: 'Published Courses', value: coursesList.length.toString(), desc: 'Active batches & video programs', icon: BookOpen, color: 'text-indigo-600' },
                { label: 'Direct Leads', value: leadsList.length.toString(), desc: 'Enquiries & admission requests', icon: MessageSquare, color: 'text-emerald-600' },
                { label: 'Published Articles', value: (blogsList.length > 0 ? blogsList.length : caList.length).toString(), desc: 'Current Affairs & Editorials', icon: FileText, color: 'text-violet-600' }
              ].map((metric, idx) => (
                <div key={idx} className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3 rounded-3xl shadow-sm hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">{metric.label}</span>
                    <metric.icon className={`w-4 h-4 ${metric.color}`} />
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{metric.value}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{metric.desc}</p>
                </div>
              ))}
            </div>

            <div className="p-6 bg-white border border-slate-200 space-y-4 rounded-3xl shadow-sm">
              <h3 className="font-bold text-sm text-slate-950">Live Site Information</h3>
              <p className="text-xs text-slate-500 leading-relaxed font-medium">
                Site parameters and database records are synchronized in real-time. Changing values inside these CMS directories pushes updates instantly to the public site layouts.
              </p>
            </div>
          </div>
        )}

        {/* TAB 2: HOME CMS (SIMPLIFIED & CLEAN) */}
        {(activeTab === 'Home' || (activeTab as string) === 'Settings') && (
          <div className="space-y-6">
            <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl shadow-sm">
              <div>
                <span className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-widest">Public Content Manager</span>
                <h2 className="text-xl font-heading font-extrabold text-slate-900 dark:text-white">Home Page Editor</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Manage Hero Slider Images, Announcement Bulletins, Social Links & YouTube Sync.
                </p>
              </div>
              <a
                href="/"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold rounded-2xl text-xs cursor-pointer shadow-sm transition-all"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Preview Home Page ↗</span>
              </a>
            </div>

            <form onSubmit={handleSaveSettings} className="p-6 sm:p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 w-full rounded-3xl shadow-sm space-y-8">
              {/* ── 1. Hero Background Images (Fixed 3840x1326 Aspect Ratio) ─────────────────────────── */}
              <div className="space-y-5 bg-slate-50/70 dark:bg-slate-800/40 p-5 sm:p-6 rounded-3xl border border-slate-200/80 dark:border-white/10 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 pb-4">
                  <div>
                    <h3 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>Hero Slider Banners (Website Top Carousel)</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Images rotate automatically every 5 seconds on the main Home Page. Recommended resolution: 3840×1326 px (or widescreen 16:9 / 21:9).
                    </p>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <span className="text-xs px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold border border-amber-500/20">
                      {settings.heroImageUrl ? settings.heroImageUrl.split(',').map(s => s.trim()).filter(Boolean).length : 0} Active Slides
                    </span>
                    <button
                      type="button"
                      onClick={handleQuickSaveBanners}
                      className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
                        bannerSaveSuccess
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 hover:bg-amber-600 text-white'
                      }`}
                    >
                      {bannerSaveSuccess ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Saved!</span>
                        </>
                      ) : (
                        <span>Save Changes</span>
                      )}
                    </button>
                  </div>
                </div>

                {/* Active Banners Grid with Reorder, Delete, and Full View */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                    <span>Current Slides (Left to Right Order)</span>
                    <span className="text-[11px] text-slate-400 font-normal">Use arrows to rearrange display order</span>
                  </div>

                  {(!settings.heroImageUrl || settings.heroImageUrl.split(',').map(s => s.trim()).filter(Boolean).length === 0) ? (
                    <div className="py-10 border-2 border-dashed border-slate-200 dark:border-white/10 rounded-2xl flex flex-col items-center justify-center text-center p-6 bg-white/50 dark:bg-slate-900/50">
                      <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-3">
                        <ImageIcon className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold text-slate-800 dark:text-white">No Banner Images Added Yet</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mt-1">
                        Upload banner images below to display an engaging, high-resolution hero slider at the top of your website.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {settings.heroImageUrl.split(',').map(s => s.trim()).filter(Boolean).map((url, idx, arr) => (
                        <div key={idx} className="relative aspect-[3840/1326] rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-white/10 group shadow-md transition-all hover:shadow-lg">
                          <img
                            src={url}
                            alt={`Hero Slide ${idx + 1}`}
                            className="w-full h-full object-cover"
                            onError={(e) => { (e.target as HTMLImageElement).src = ''; }}
                          />
                          {/* Slide Index Badge */}
                          <div className="absolute top-2 left-2 flex items-center gap-1.5 z-10">
                            <span className="text-[10px] font-black text-amber-400 bg-slate-950/85 backdrop-blur-xs px-2.5 py-0.5 rounded-lg border border-amber-500/30 shadow-xs">
                              Slide #{idx + 1}
                            </span>
                            {idx === 0 && (
                              <span className="text-[9px] font-bold text-emerald-400 bg-slate-950/85 px-2 py-0.5 rounded-md border border-emerald-500/30">
                                Primary
                              </span>
                            )}
                          </div>

                          {/* Hover Action Controls */}
                          <div className="absolute top-2 right-2 flex items-center gap-1 z-10 bg-slate-950/80 backdrop-blur-xs p-1 rounded-xl border border-white/10 opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                            {/* Move Left */}
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveBannerSlide(idx, idx - 1)}
                              className="p-1 hover:bg-white/20 text-white rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                              title="Move slide left"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            {/* Move Right */}
                            <button
                              type="button"
                              disabled={idx === arr.length - 1}
                              onClick={() => moveBannerSlide(idx, idx + 1)}
                              className="p-1 hover:bg-white/20 text-white rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                              title="Move slide right"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            {/* Open Full Image */}
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 hover:bg-white/20 text-white rounded-lg transition-colors"
                              title="Open full size"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            {/* Delete */}
                            <button
                              type="button"
                              onClick={() => {
                                const list = settings.heroImageUrl ? settings.heroImageUrl.split(',').map(s => s.trim()).filter(Boolean) : [];
                                list.splice(idx, 1);
                                setSettings(prev => ({ ...prev, heroImageUrl: list.join(', ') }));
                              }}
                              className="p-1 bg-red-500/80 hover:bg-red-600 text-white rounded-lg transition-colors cursor-pointer"
                              title="Remove slide"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Image URL preview footer */}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent p-2 text-[10px] text-slate-300 font-mono truncate">
                            {url}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Upload / Add Action Buttons */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                    {/* 1. Direct Computer File Upload */}
                    <label className={`relative flex items-center justify-center gap-3 p-4 border-2 border-dashed rounded-2xl cursor-pointer transition-all ${
                      bannerUploading
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-amber-300 dark:border-amber-500/30 hover:border-amber-500 bg-white dark:bg-slate-900 hover:bg-amber-500/5'
                    }`}>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/svg+xml"
                        multiple
                        disabled={bannerUploading}
                        onChange={handleBannerUpload}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                      {bannerUploading ? (
                        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-xs">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Uploading banner image(s) to server...</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                            <Upload className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-800 dark:text-white">
                              Upload Banners from Computer
                            </p>
                            <p className="text-[10px] text-slate-400">
                              Click or drag &amp; drop (JPG, PNG, WEBP)
                            </p>
                          </div>
                        </div>
                      )}
                    </label>

                    {/* 2. Media Manager (DAM) Picker */}
                    <button
                      type="button"
                      onClick={() => setMediaPickerConfig({ isOpen: true, field: 'heroImageUrl', allowedTypes: ['IMAGE'] })}
                      className="flex items-center justify-center gap-3 p-4 border-2 border-dashed border-slate-300 dark:border-white/20 hover:border-blue-400 bg-white dark:bg-slate-900 hover:bg-blue-500/5 rounded-2xl cursor-pointer transition-all text-left"
                    >
                      <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                        <FolderOpen className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-800 dark:text-white">
                          Pick from Media Manager (DAM)
                        </p>
                        <p className="text-[10px] text-slate-400">
                          Select previously uploaded asset
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* Direct URL Input Row */}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="url"
                      placeholder="Or paste external image URL directly (e.g. https://...)"
                      value={bannerUrlInput}
                      onChange={(e) => setBannerUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddBannerUrl();
                        }
                      }}
                      className="flex-1 px-4 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-mono text-slate-900 dark:text-white focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddBannerUrl}
                      className="px-4 py-2.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-bold hover:bg-amber-500 dark:hover:bg-amber-400 dark:hover:text-black transition-colors cursor-pointer shrink-0"
                    >
                      Add URL
                    </button>
                  </div>

                  {/* Comma-separated Bulk Editor (collapsible) */}
                  <details className="text-xs pt-1 group">
                    <summary className="cursor-pointer text-[11px] font-semibold text-slate-400 hover:text-amber-500 transition-colors select-none">
                      ▸ Advanced: Edit Raw Comma-Separated URLs
                    </summary>
                    <div className="mt-2 space-y-1">
                      <textarea
                        rows={2}
                        placeholder="https://example.com/banner1.jpg, https://example.com/banner2.jpg"
                        value={settings.heroImageUrl || ''}
                        onChange={(e) => setSettings(prev => ({ ...prev, heroImageUrl: e.target.value }))}
                        className="w-full px-4 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                  </details>
                </div>
              </div>

              {/* ── 2. Promotional Overlay Banner (Website Popup Modal) ─────────────────────────── */}
              <div className="space-y-5 bg-gradient-to-br from-amber-500/5 via-blue-500/5 to-transparent p-5 sm:p-6 rounded-3xl border border-amber-500/30 dark:border-amber-500/20 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 pb-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                          2. Website Popup Promotional Banner (Coaching Style Overlay)
                        </h3>
                        <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase ${
                          settings.promoBanner?.enabled
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                        }`}>
                          {settings.promoBanner?.enabled ? 'Active / Live' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                        Shows this promotional banner overlay whenever a visitor opens or refreshes the website (standard coaching style). Visitors can click the banner to visit your course/offer link, or dismiss it with the [✕] button.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    {/* Live Preview Button */}
                    <button
                      type="button"
                      disabled={!settings.promoBanner?.imageUrl}
                      onClick={() => setPreviewPromoModal(true)}
                      className="px-3.5 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-white/20 hover:border-amber-400 text-slate-700 dark:text-slate-200 hover:text-amber-600 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Preview Popup</span>
                    </button>

                    {/* Quick Save */}
                    <button
                      type="button"
                      onClick={handleQuickSavePromoBanner}
                      className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
                        promoSaveSuccess
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 hover:bg-amber-600 text-white'
                      }`}
                    >
                      {promoSaveSuccess ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Saved!</span>
                        </>
                      ) : (
                        <span>Save Promo Banner</span>
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left: Settings Form */}
                  <div className="lg:col-span-7 space-y-4">
                    {/* Enable / Disable Switch */}
                    <div className="flex items-center justify-between p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">Enable Popup Banner on Website</p>
                        <p className="text-[11px] text-slate-400">Pops up on website visits/refresh when active</p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(settings.promoBanner?.enabled)}
                          onChange={(e) => {
                            setSettings(prev => ({
                              ...prev,
                              promoBanner: {
                                ...(prev.promoBanner || { imageUrl: '' }),
                                enabled: e.target.checked
                              }
                            }));
                          }}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-amber-500" />
                      </label>
                    </div>

                    {/* Banner Image Upload Controls */}
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Promotional Banner Poster Image *
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Direct File Upload */}
                        <label className={`relative flex items-center justify-center gap-2.5 p-3.5 border-2 border-dashed rounded-2xl cursor-pointer transition-all ${
                          promoUploading
                            ? 'border-amber-400 bg-amber-500/10'
                            : 'border-slate-300 dark:border-white/20 hover:border-amber-400 bg-white dark:bg-slate-900'
                        }`}>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={promoUploading}
                            onChange={handlePromoBannerUpload}
                            className="absolute inset-0 opacity-0 cursor-pointer"
                          />
                          {promoUploading ? (
                            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-bold">
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Uploading poster...</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 text-xs font-bold">
                              <Upload className="w-4 h-4 text-amber-500" />
                              <span>Upload Poster from Computer</span>
                            </div>
                          )}
                        </label>

                        {/* Media Picker DAM */}
                        <button
                          type="button"
                          onClick={() => setMediaPickerConfig({ isOpen: true, field: 'promoBannerImage', allowedTypes: ['IMAGE'] })}
                          className="flex items-center justify-center gap-2 p-3.5 border-2 border-dashed border-slate-300 dark:border-white/20 hover:border-blue-400 bg-white dark:bg-slate-900 rounded-2xl cursor-pointer transition-all text-xs font-bold text-slate-700 dark:text-slate-200"
                        >
                          <FolderOpen className="w-4 h-4 text-blue-500" />
                          <span>Pick from Media Manager</span>
                        </button>
                      </div>

                      {/* Direct URL input */}
                      <input
                        type="url"
                        placeholder="Or paste banner image URL (https://...)"
                        value={settings.promoBanner?.imageUrl || ''}
                        onChange={(e) => {
                          setSettings(prev => ({
                            ...prev,
                            promoBanner: {
                              ...(prev.promoBanner || { enabled: true }),
                              imageUrl: e.target.value
                            }
                          }));
                        }}
                        className="w-full px-4 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-mono text-slate-900 dark:text-white"
                      />
                    </div>

                    {/* Target Link URL */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Target Link URL (OnClick Action)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. /courses/72nd-bpsc or /test-series or https://wa.me/..."
                        value={settings.promoBanner?.linkUrl || ''}
                        onChange={(e) => {
                          setSettings(prev => ({
                            ...prev,
                            promoBanner: {
                              ...(prev.promoBanner || { enabled: true, imageUrl: '' }),
                              linkUrl: e.target.value
                            }
                          }));
                        }}
                        className="w-full px-4 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white font-mono"
                      />
                      <p className="text-[10px] text-slate-400">
                        When student clicks anywhere on the banner poster, they will be redirected to this link.
                      </p>
                    </div>

                    {/* Title */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Banner Title / Announcement Note (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 72nd BPSC Foundation Batch Admissions Open"
                        value={settings.promoBanner?.title || ''}
                        onChange={(e) => {
                          setSettings(prev => ({
                            ...prev,
                            promoBanner: {
                              ...(prev.promoBanner || { enabled: true, imageUrl: '' }),
                              title: e.target.value
                            }
                          }));
                        }}
                        className="w-full px-4 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Right: Live Poster Card Preview */}
                  <div className="lg:col-span-5 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                      <span>Live Poster Preview</span>
                      {settings.promoBanner?.imageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setSettings(prev => ({
                              ...prev,
                              promoBanner: {
                                ...(prev.promoBanner || { enabled: false }),
                                imageUrl: ''
                              }
                            }));
                          }}
                          className="text-red-500 hover:text-red-600 text-[11px] cursor-pointer"
                        >
                          Remove Poster
                        </button>
                      )}
                    </div>

                    {settings.promoBanner?.imageUrl ? (
                      <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-950 shadow-md">
                        <img
                          src={settings.promoBanner.imageUrl}
                          alt="Promo Preview"
                          className="w-full h-auto max-h-[320px] object-contain mx-auto"
                        />
                        {settings.promoBanner.linkUrl && (
                          <div className="p-2.5 bg-slate-950/90 border-t border-white/10 text-white flex items-center justify-between text-[11px]">
                            <span className="truncate text-slate-300 font-mono">
                              {settings.promoBanner.linkUrl}
                            </span>
                            <span className="text-[10px] bg-amber-500 text-slate-950 font-extrabold px-2 py-0.5 rounded-md shrink-0">
                              Opens Link
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="h-48 border-2 border-dashed border-slate-200 dark:border-white/10 rounded-2xl flex flex-col items-center justify-center p-4 text-center">
                        <ImageIcon className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
                        <p className="text-xs font-bold text-slate-500">No Banner Image Selected</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Upload your promotional poster to see live preview
                        </p>
                      </div>
                    )}

                    <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300 space-y-1">
                      <p className="font-bold flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Display behavior:</span>
                      </p>
                      <p className="text-[10px] text-slate-600 dark:text-slate-300">
                        Shows centered on screen on every visit/refresh. Students close it with the red [✕] button at top right or clicking outside.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* ── 3. Live "What's New" Updates Manager ─────────────────────────── */}
              <div className="space-y-4 border-t border-slate-100 dark:border-white/10 pt-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-white/10 pb-3">
                  <div>
                    <h3 className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
                      <span>3. Live &quot;What&apos;s New&quot; Updates Manager</span>
                    </h3>
                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                      Manage all live website updates (Current Affairs, Strategy Articles, Batches, PYQs &amp; custom announcements).
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* SYNC ALL LIVE SITE UPDATES BUTTON */}
                    <button
                      type="button"
                      onClick={() => {
                        const feed: Array<{ date: string; text: string; link?: string; isNew?: boolean; createdAt?: string }> = [];

                        // 1. Existing announcements
                        if (Array.isArray(settings.announcements) && settings.announcements.length > 0) {
                          feed.push(...settings.announcements);
                        }

                        // 2. Latest Daily CA
                        if (Array.isArray(caList) && caList.length > 0) {
                          caList.slice(0, 2).forEach((ca: CurrentAffairArticle) => {
                            const text = `Current Affairs: ${ca.title}`;
                            if (!feed.some(item => item.text === text)) {
                              feed.push({ date: 'DAILY CA', text, link: '/current-affairs/daily', isNew: true, createdAt: ca.publishDate || new Date().toISOString() });
                            }
                          });
                        }

                        // 3. Latest Blogs
                        if (Array.isArray(blogsList) && blogsList.length > 0) {
                          blogsList.slice(0, 2).forEach((blog: BlogItem) => {
                            const text = `New Strategy Article: ${blog.title}`;
                            if (!feed.some(item => item.text === text)) {
                              feed.push({ date: 'ARTICLE', text, link: `/blog/${blog.id}`, isNew: true, createdAt: blog.publishDate || new Date().toISOString() });
                            }
                          });
                        }

                        // 4. Latest Courses
                        if (Array.isArray(coursesList) && coursesList.length > 0) {
                          coursesList.slice(0, 2).forEach((course: Course) => {
                            const text = `Batch Announcement: ${course.title}`;
                            if (!feed.some(item => item.text === text)) {
                              feed.push({ date: 'ADMISSIONS', text, link: '/courses', isNew: true, createdAt: new Date().toISOString() });
                            }
                          });
                        }

                        // 5. Default platform updates if few items
                        const defaults = [
                          { date: 'ADMISSIONS', text: 'Admissions open for 72nd BPSC Prelims & Mains Mentorship Program.', link: '/contact?enquiry=enroll', isNew: true, createdAt: new Date().toISOString() },
                          { date: 'TEST SERIES', text: '71st BPSC Prelims All India Mock Test Series schedule announced.', link: '/test-series', isNew: true, createdAt: new Date().toISOString() },
                          { date: 'DOWNLOADS', text: 'Free Mains Value Added Notes & Model Topper Answer Copies available.', link: '/downloads', isNew: false, createdAt: new Date().toISOString() }
                        ];

                        defaults.forEach(def => {
                          if (!feed.some(item => item.text === def.text)) {
                            feed.push(def);
                          }
                        });

                        setSettings(prev => ({ ...prev, announcements: feed }));
                      }}
                      className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm transition-all"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Sync Live Site Feed</span>
                    </button>

                    {/* ADD NEW ITEM BUTTON */}
                    <button
                      type="button"
                      onClick={() => {
                        const current = settings.announcements || [];
                        const today = new Date();
                        const dateStr = `${today.getDate()} ${today.toLocaleString('en-US', { month: 'short' }).toUpperCase()}`;
                        setSettings({
                          ...settings,
                          announcements: [
                            { date: dateStr, text: 'New Batch Announcement', link: '/courses', isNew: true, createdAt: new Date().toISOString() },
                            ...current
                          ]
                        });
                      }}
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm transition-all"
                    >
                      <Plus className="w-4 h-4" />
                      <span>+ Add What&apos;s New Item</span>
                    </button>
                  </div>
                </div>

                {(settings.announcements || []).length === 0 ? (
                  <div className="p-6 bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl text-center space-y-2">
                    <p className="text-xs text-slate-400 italic">No &quot;What&apos;s New&quot; items currently published.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSettings({
                          ...settings,
                          announcements: [
                            { date: 'ADMISSIONS', text: 'Admissions open for 72nd BPSC Prelims & Mains Mentorship Program.', link: '/contact?enquiry=enroll', isNew: true },
                            { date: 'TEST SERIES', text: '71st BPSC Prelims All India Mock Test Series schedule announced.', link: '/test-series', isNew: true },
                            { date: 'DOWNLOADS', text: 'Free Mains Value Added Notes & Model Topper Answer Copies available.', link: '/downloads', isNew: false }
                          ]
                        });
                      }}
                      className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl hover:bg-amber-500 hover:text-slate-950 transition-colors"
                    >
                      Load Sample Platform Updates
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(settings.announcements || []).map((ann, idx) => (
                      <div key={idx} className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10 rounded-2xl space-y-3 relative group">
                        <div className="flex items-center justify-between gap-3 border-b border-slate-200/60 dark:border-white/10 pb-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-lg uppercase tracking-widest font-mono">
                              Item #{idx + 1}
                            </span>

                            {/* NEW BADGE TOGGLE BUTTON */}
                            <button
                              type="button"
                              onClick={() => {
                                const updated = [...(settings.announcements || [])];
                                updated[idx] = { ...updated[idx], isNew: !(updated[idx].isNew !== false) };
                                setSettings({ ...settings, announcements: updated });
                              }}
                              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[10px] font-black transition-all cursor-pointer border ${
                                ann.isNew !== false
                                  ? 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400 shadow-2xs'
                                  : 'bg-slate-200/80 dark:bg-slate-700/80 border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400'
                              }`}
                              title="Click to toggle NEW badge"
                            >
                              <span className={`w-2 h-2 rounded-full ${ann.isNew !== false ? 'bg-red-500 animate-pulse' : 'bg-slate-400'}`} />
                              <span>{ann.isNew !== false ? '🔴 NEW BADGE ON' : '⚪ NEW BADGE OFF'}</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            {/* Reorder Buttons */}
                            {idx > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = [...(settings.announcements || [])];
                                  const temp = updated[idx];
                                  updated[idx] = updated[idx - 1];
                                  updated[idx - 1] = temp;
                                  setSettings({ ...settings, announcements: updated });
                                }}
                                className="px-2 py-1 text-[10px] font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg cursor-pointer"
                                title="Move Up"
                              >
                                ⬆️
                              </button>
                            )}
                            {idx < (settings.announcements || []).length - 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = [...(settings.announcements || [])];
                                  const temp = updated[idx];
                                  updated[idx] = updated[idx + 1];
                                  updated[idx + 1] = temp;
                                  setSettings({ ...settings, announcements: updated });
                                }}
                                className="px-2 py-1 text-[10px] font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg cursor-pointer"
                                title="Move Down"
                              >
                                ⬇️
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                const updated = (settings.announcements || []).filter((_, i) => i !== idx);
                                setSettings({ ...settings, announcements: updated });
                              }}
                              className="text-xs font-bold text-red-500 hover:text-red-700 hover:underline cursor-pointer ml-2"
                            >
                              Remove 🗑️
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                          <div className="sm:col-span-3 space-y-1">
                            <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Date / Tag (e.g. ADMISSIONS)</label>
                            <input
                              type="text"
                              value={ann.date || ''}
                              placeholder="ADMISSIONS"
                              onChange={(e) => {
                                const updated = [...(settings.announcements || [])];
                                updated[idx] = { ...updated[idx], date: e.target.value };
                                setSettings({ ...settings, announcements: updated });
                              }}
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white uppercase tracking-wider"
                            />
                          </div>

                          <div className="sm:col-span-6 space-y-1">
                            <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Update / Notice Text</label>
                            <input
                              type="text"
                              value={ann.text || ''}
                              placeholder="Enter What's New update description..."
                              onChange={(e) => {
                                const updated = [...(settings.announcements || [])];
                                updated[idx] = { ...updated[idx], text: e.target.value };
                                setSettings({ ...settings, announcements: updated });
                              }}
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white"
                            />
                          </div>

                          <div className="sm:col-span-3 space-y-1">
                            <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Target Link URL (Optional)</label>
                            <input
                              type="text"
                              value={ann.link || ''}
                              placeholder="/test-series or https://..."
                              onChange={(e) => {
                                const updated = [...(settings.announcements || [])];
                                updated[idx] = { ...updated[idx], link: e.target.value };
                                setSettings({ ...settings, announcements: updated });
                              }}
                              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-mono text-slate-800 dark:text-slate-200"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ── 3. Contact & Social Links ─────────────────────────── */}
              <div className="border-t border-slate-100 dark:border-white/10 pt-6 space-y-4">
                <h3 className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider">
                  3. Contact & Social Media Links
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">WhatsApp Link</label>
                    <input
                      type="text"
                      placeholder="https://wa.me/919709992093"
                      value={settings.whatsappLink || ''}
                      onChange={(e) => setSettings({ ...settings, whatsappLink: e.target.value })}
                      className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Telegram Link</label>
                    <input
                      type="text"
                      placeholder="https://t.me/Finalattemptofficial"
                      value={settings.telegramLink || ''}
                      onChange={(e) => setSettings({ ...settings, telegramLink: e.target.value })}
                      className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="w-full px-6 py-3.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md transition-all cursor-pointer"
              >
                💾 Save Home Page Configurations
              </button>
            </form>

            {/* YouTube Synchronizer Dashboard */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 sm:p-8 rounded-3xl shadow-sm space-y-6">
              <div className="border-b border-slate-100 dark:border-white/10 pb-4 space-y-1">
                <h3 className="font-heading font-extrabold text-sm text-slate-900 dark:text-white">YouTube Channel Automatic Sync</h3>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                  Direct connection with YouTube Data API v3. Synchronizes content from `@finalattemptofficial` every 30 minutes.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-white/10 rounded-2xl space-y-1">
                  <span className="block text-[9px] uppercase font-bold text-slate-400">Last Sync Time</span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {youtubeStatus.lastSyncTime ? youtubeStatus.lastSyncTime : 'Never Synced'}
                  </span>
                </div>
                <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-white/10 rounded-2xl space-y-1">
                  <span className="block text-[9px] uppercase font-bold text-slate-400">Videos Synced</span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{youtubeStatus.videosSynced}</span>
                </div>
                <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-white/10 rounded-2xl space-y-1">
                  <span className="block text-[9px] uppercase font-bold text-slate-400">Sync Status</span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold border ${youtubeStatus.status === 'SUCCESS'
                      ? 'bg-emerald-50 text-emerald-705 border-emerald-200'
                      : youtubeStatus.status === 'FAILURE'
                        ? 'bg-red-50 text-red-705 border-red-200'
                        : 'bg-blue-50 text-blue-705 border-blue-200'
                    }`}>
                    {youtubeStatus.status}
                  </span>
                </div>
              </div>

              {youtubeStatus.error && (
                <div className="p-4 bg-red-50 border border-red-100 text-red-800 rounded-2xl text-xs font-medium space-y-1">
                  <span className="block text-[9px] uppercase font-bold text-red-500">Last Execution Error</span>
                  <p>{youtubeStatus.error}</p>
                </div>
              )}

              <button
                type="button"
                disabled={syncingYoutube}
                onClick={handleTriggerYoutubeSync}
                className="px-6 py-3 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-slate-950 font-bold text-xs uppercase rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer w-full md:w-auto"
              >
                {syncingYoutube ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>Synchronizing YouTube...</span>
                  </>
                ) : (
                  <>
                    <span>🔄 Sync YouTube Now</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* TAB: ABOUT PAGE CMS */}
        {(activeTab === 'About' || (activeTab as string) === 'About Page' || (activeTab as string) === 'About Page CMS') && (
          <div className="space-y-6">
            <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl shadow-sm">
              <div>
                <span className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-widest">Public Content Manager</span>
                <h2 className="text-xl font-heading font-extrabold text-slate-900 dark:text-white">About Us Page CMS Editor</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Manage main titles, sub-headings, mission statements, vision, and core values displayed on `/about`.
                </p>
              </div>
              <a
                href="/about"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold rounded-2xl text-xs cursor-pointer shadow-sm transition-all"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Preview /about ↗</span>
              </a>
            </div>

            <form onSubmit={handleSaveSettings} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 sm:p-8 rounded-3xl space-y-6 shadow-sm">
              <div className="space-y-4">
                <h3 className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider border-b border-slate-100 dark:border-white/10 pb-3">
                  1. Page Hero Title & Sub-Heading
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Main Heading Title</label>
                    <input
                      type="text"
                      placeholder="One Mentor. One Strategy. One Final Attempt."
                      value={settings.aboutTitle || ''}
                      onChange={(e) => setSettings({ ...settings, aboutTitle: e.target.value })}
                      className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white font-bold"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Sub-heading Description</label>
                    <input
                      type="text"
                      placeholder="Final Attempt is BPSC's premium prep ecosystem..."
                      value={settings.aboutSubtitle || ''}
                      onChange={(e) => setSettings({ ...settings, aboutSubtitle: e.target.value })}
                      className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4 border-t border-slate-100 dark:border-white/10 pt-6">
                <h3 className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider border-b border-slate-100 dark:border-white/10 pb-3">
                  2. Core Pillars: Mission, Vision, and Values
                </h3>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Our Mission Statement</label>
                  <textarea
                    rows={3}
                    placeholder="To democratize civil services coaching in Bihar..."
                    value={settings.aboutMission || ''}
                    onChange={(e) => setSettings({ ...settings, aboutMission: e.target.value })}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Our Vision Statement</label>
                  <textarea
                    rows={3}
                    placeholder="To be recognized as Bihar's most trusted gateway for administrative leadership..."
                    value={settings.aboutVision || ''}
                    onChange={(e) => setSettings({ ...settings, aboutVision: e.target.value })}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Core Values Description</label>
                  <textarea
                    rows={3}
                    placeholder="Upholding transparency in feedback, diagnostic dashboards, strict study schedules..."
                    value={settings.aboutValues || ''}
                    onChange={(e) => setSettings({ ...settings, aboutValues: e.target.value })}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* 3. Methodology & Strategic Approach Editor */}
              <div className="space-y-4 border-t border-slate-100 dark:border-white/10 pt-6">
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/10 pb-3">
                  <h3 className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider">
                    3. Methodology & Core Strategic Approach (4 Steps)
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const current = settings.aboutMethodology || [
                        { title: 'Micro-Scheduling', desc: 'Dividing massive GS books into weekly targeted syllabus schedules.' },
                        { title: 'Daily Evaluation', desc: 'Mandatory daily answer writing checks by experienced evaluators.' },
                        { title: 'Bihar Focus', desc: 'Extensive state geography, budget digests, and economic statistics.' },
                        { title: 'Officer Mentorship', desc: 'Direct workshops and feedback sessions with selected public administrators.' }
                      ];
                      setSettings({ ...settings, aboutMethodology: current });
                    }}
                    className="text-[10px] font-extrabold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Reset Defaults
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[0, 1, 2, 3].map((idx) => {
                    const defaultSteps = [
                      { title: 'Micro-Scheduling', desc: 'Dividing massive GS books into weekly targeted syllabus schedules.' },
                      { title: 'Daily Evaluation', desc: 'Mandatory daily answer writing checks by experienced evaluators.' },
                      { title: 'Bihar Focus', desc: 'Extensive state geography, budget digests, and economic statistics.' },
                      { title: 'Officer Mentorship', desc: 'Direct workshops and feedback sessions with selected public administrators.' }
                    ];
                    const currentArr = settings.aboutMethodology || defaultSteps;
                    const step = currentArr[idx] || defaultSteps[idx];

                    return (
                      <div key={idx} className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10 rounded-2xl space-y-2">
                        <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest">Step 0{idx + 1}</span>
                        <input
                          type="text"
                          placeholder={`Step 0${idx + 1} Title`}
                          value={step.title}
                          onChange={(e) => {
                            const newTitle = e.target.value;
                            const updatedArr = [...currentArr];
                            updatedArr[idx] = { ...step, title: newTitle };
                            setSettings({ ...settings, aboutMethodology: updatedArr });
                          }}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white"
                        />
                        <textarea
                          rows={2}
                          placeholder={`Step 0${idx + 1} Description`}
                          value={step.desc}
                          onChange={(e) => {
                            const newDesc = e.target.value;
                            const updatedArr = [...currentArr];
                            updatedArr[idx] = { title: step.title, desc: newDesc };
                            setSettings({ ...settings, aboutMethodology: updatedArr });
                          }}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 4. Mentorship Board (Faculty Panel) Management */}
              <div className="space-y-4 border-t border-slate-100 dark:border-white/10 pt-6">
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/10 pb-3">
                  <div>
                    <h3 className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider">
                      4. Expert Faculty Panel (Mentorship Board)
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      View, edit, reorder, or remove faculty members displayed on the About page.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFacultyModal({ isOpen: true, data: { name: '', role: 'Senior GS Faculty', experience: '10+ Years', bio: '', avatar: '' } })}
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Faculty</span>
                  </button>
                </div>

                {facultyList.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2">No faculty members found. Click above to add one.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {facultyList.map((fac, i) => (
                      <div key={fac.id || i} className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10 rounded-2xl space-y-3 relative group">
                        <div className="flex items-center gap-3">
                          <img
                            src={fac.avatar || 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&q=80&w=200'}
                            alt={fac.name}
                            className="w-12 h-12 rounded-xl object-cover border border-amber-500/40 shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <h4 className="font-bold text-xs text-slate-900 dark:text-white truncate">{fac.name}</h4>
                            <p className="text-[10px] text-amber-600 font-semibold">{fac.role}</p>
                            <p className="text-[9px] text-slate-400">{fac.experience} Exp</p>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">{fac.bio}</p>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/10 text-[10px]">
                          <span className="text-slate-400 font-mono">Position #{i + 1}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setFacultyModal({ isOpen: true, data: { ...fac } })}
                              className="px-2 py-1 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg border border-slate-200 dark:border-white/10 font-bold hover:bg-slate-100"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!confirm(`Delete faculty "${fac.name}"?`)) return;
                                try {
                                  const identifier = fac.id || fac.name;
                                  setFacultyList(prev => prev.filter((f, idx) => f.id ? f.id !== fac.id : idx !== i));
                                  if (identifier) {
                                    await db.deleteFaculty(identifier);
                                  }
                                  fetchCMSData();
                                } catch (err) { console.error('Error deleting faculty:', err); }
                              }}
                              className="px-2 py-1 bg-red-50 text-red-600 rounded-lg border border-red-200 font-bold hover:bg-red-100 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 5. Hall of Fame (Toppers & Achievers) Management */}
              <div className="space-y-4 border-t border-slate-100 dark:border-white/10 pt-6">
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/10 pb-3">
                  <div>
                    <h3 className="font-heading font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider">
                      5. BPSC Achievers & Toppers (Hall of Fame)
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      View, edit, reorder, or remove selected toppers displayed in the Hall of Fame on the About page.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTopperModal({ isOpen: true, data: { id: '', name: '', rank: 'Rank 01 - 70th BPSC', exam: 'BPSC', course: '', service: 'Sub-Divisional Officer (SDO)', district: '', photo: '', year: new Date().getFullYear(), story: '' } })}
                    className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Topper</span>
                  </button>
                </div>

                {toppersList.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2">No toppers found. Click above to add one.</p>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {toppersList.map((top, i) => (
                      <div key={top.id || i} className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10 rounded-2xl text-center space-y-2 relative group">
                        <img
                          src={top.photo || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200'}
                          alt={top.name}
                          className="w-16 h-16 rounded-full object-cover border-2 border-amber-500 mx-auto shadow-sm"
                        />
                        <div>
                          <h4 className="font-bold text-xs text-slate-900 dark:text-white truncate">{top.name}</h4>
                          <p className="text-[10px] text-amber-600 font-extrabold">{top.rank}</p>
                          <p className="text-[9px] text-slate-400 font-bold uppercase">{top.service}</p>
                        </div>

                        <div className="flex items-center justify-center gap-1.5 pt-2 border-t border-slate-200/60 dark:border-white/10 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setTopperModal({ isOpen: true, data: { ...top } })}
                            className="px-2.5 py-1 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg border border-slate-200 dark:border-white/10 font-bold hover:bg-slate-100"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!confirm(`Delete topper "${top.name}"?`)) return;
                              try {
                                const identifier = top.id || top.name;
                                setToppersList(prev => prev.filter((t, idx) => t.id ? t.id !== top.id : idx !== i));
                                if (identifier) {
                                  await db.deleteResult(identifier);
                                }
                                fetchCMSData();
                              } catch (err) { console.error('Error deleting topper:', err); }
                            }}
                            className="px-2 py-1 bg-red-50 text-red-600 rounded-lg border border-red-200 font-bold hover:bg-red-100 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider rounded-2xl shadow-md transition-all cursor-pointer"
              >
                💾 Save About Us Page Changes
              </button>
            </form>
          </div>
        )}

        {/* TAB: PAPER RESULTS (STANDALONE HTML LEADERBOARD) */}
        {activeTab === 'Paper Results' && (
          <MockLeaderboardCMS getAdminAuthHeaders={getAdminAuthHeaders} />
        )}

        {/* TAB: SYSTEM RULES & CMS CONTROLS */}
        {activeTab === 'System Rules' && (
          <SystemControlsCMS
            settings={settings}
            setSettings={setSettings}
            getAdminAuthHeaders={getAdminAuthHeaders}
            backendUrl={BACKEND_URL}
          />
        )}

        {/* TAB: SUPER ADMIN CONSOLE */}
        {activeTab === 'Super Admin Console' && isSuperAdmin && (
          <div className="space-y-8">
            <div className="bg-gradient-to-br from-slate-900 to-amber-950 border border-amber-500/30 p-8 rounded-3xl text-white space-y-4 shadow-2xl relative overflow-hidden">
              <div className="absolute -right-12 -bottom-12 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl" />
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 bg-amber-500/20 border border-amber-500/30 px-3 py-1 rounded-xl inline-block">
                👑 Super Admin Master Console
              </span>
              <h2 className="text-2xl sm:text-3xl font-heading font-black">Platform Master Controls &amp; Feature Toggles</h2>
              <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                As Super Admin, you have full unrestricted access to institutional student roll numbers, system-wide flags, anti-piracy policies, offline store overrides, user roles management, and CMS permissions.
              </p>
            </div>

            {/* Student Roll Number Master Station & Automation */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 sm:p-8 rounded-3xl shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
                <div>
                  <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-lg flex items-center gap-2">
                    <span>🎓 Student Roll Number Master Station</span>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-600 border border-amber-500/20 uppercase">
                      Institutional ID System
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Manage student roll numbers across batches, auto-generate sequential IDs, and export complete student rosters.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExportStudentsCSV}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-xs"
                  >
                    <Download className="w-4 h-4 text-amber-500" />
                    <span>Export CSV Master</span>
                  </button>
                </div>
              </div>

              {/* Stats Counters */}
              {(() => {
                const totalStudents = usersList.filter(u => u.role === 'student' || !u.role).length;
                const assignedCount = usersList.filter(u => (u.role === 'student' || !u.role) && Boolean(u.rollNumber)).length;
                const unassignedCount = totalStudents - assignedCount;
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-white/5">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Total Enrolled / Registered Students</div>
                      <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">{totalStudents}</div>
                      <div className="text-[10px] text-slate-500 mt-1">Platform wide student pool</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
                      <div className="text-[10px] uppercase font-bold text-emerald-600 dark:text-emerald-400">Assigned Roll Numbers</div>
                      <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{assignedCount}</div>
                      <div className="text-[10px] text-emerald-700/70 dark:text-emerald-400/70 mt-1">Active verified roll numbers</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20">
                      <div className="text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400">Pending / Missing Roll Numbers</div>
                      <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{unassignedCount}</div>
                      <div className="text-[10px] text-amber-700/70 dark:text-amber-400/70 mt-1">Students awaiting auto-numbering</div>
                    </div>
                  </div>
                );
              })()}

              {/* Auto Assign Action Bar */}
              <div className="p-5 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/25 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="font-extrabold text-xs text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                    <span>⚡ One-Click Roll Number Auto-Assign Engine</span>
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
                    Assign sequential IDs (e.g. <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{rollPrefix}0001</span> onwards) to every student who currently has no roll number. Existing roll numbers are never overwritten.
                  </p>
                </div>
                <div className="flex items-center gap-3 w-full md:w-auto">
                  <div className="space-y-0.5">
                    <span className="text-[9px] font-bold uppercase text-slate-400 block">Roll Prefix</span>
                    <input
                      type="text"
                      value={rollPrefix}
                      onChange={(e) => setRollPrefix(e.target.value)}
                      placeholder="FA-2026-"
                      className="w-28 px-3 py-1.5 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white shadow-inner"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isAssigningRolls}
                    onClick={handleAutoAssignRollNumbers}
                    className="mt-3 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-slate-950 font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    {isAssigningRolls ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Assigning...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-3.5 h-3.5 fill-current" />
                        <span>Auto-Assign Missing Roll Numbers</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Master Security & Anti-Piracy Policies */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 sm:p-8 rounded-3xl space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-4">
                <div>
                  <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-base flex items-center gap-2">
                    <span>🛡️ Platform Security &amp; Anti-Piracy Safeguards</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Central enforcement switches for student device concurrency, dynamic roll watermarking, and materials copy-protection.
                  </p>
                </div>
                <span className="px-3 py-1 bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 w-fit">
                  🔒 Enterprise Security
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                {[
                  {
                    key: 'securityRollWatermark',
                    title: '🎓 Dynamic Roll Watermark Overlay',
                    desc: 'Overlays student name & roll number across protected PDF readers & lesson playback.',
                    defaultVal: true,
                    badge: 'Anti-Leak',
                    badgeColor: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/20'
                  },
                  {
                    key: 'singleDeviceSession',
                    title: '📱 Single Concurrent Device Session',
                    desc: 'Restricts simultaneous logins to a single browser session per student account.',
                    defaultVal: false,
                    badge: 'Account Sharing',
                    badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
                  },
                  {
                    key: 'disableContentCopy',
                    title: '🚫 Anti-Copy & Right-Click Lock',
                    desc: 'Blocks text copying, right-click context menu, and inspector shortcuts on study material.',
                    defaultVal: true,
                    badge: 'IP Protection',
                    badgeColor: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20'
                  },
                  {
                    key: 'maintenanceMode',
                    title: '🚧 Platform Maintenance Mode',
                    desc: 'Shows maintenance banner to public visitors while allowing super admin bypass.',
                    defaultVal: false,
                    badge: 'Ops Mode',
                    badgeColor: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20'
                  }
                ].map((sec) => {
                  const isEnabled = sec.defaultVal === false
                    ? Boolean(settings.featureFlags?.[sec.key])
                    : settings.featureFlags?.[sec.key] !== false;

                  const toggleSec = async () => {
                    const nextVal = !isEnabled;
                    const updatedFlags = {
                      ...settings.featureFlags,
                      [sec.key]: nextVal
                    };
                    const updatedSettings = { ...settings, featureFlags: updatedFlags };
                    setSettings(prev => ({
                      ...prev,
                      featureFlags: { ...prev.featureFlags, [sec.key]: nextVal }
                    }));
                    try {
                      const res = await fetch(`${BACKEND_URL}/api/settings`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                        body: JSON.stringify(updatedSettings)
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok || data.success === false) {
                        setSettings(prev => ({
                          ...prev,
                          featureFlags: { ...prev.featureFlags, [sec.key]: isEnabled }
                        }));
                        alert(`Failed to update "${sec.title}": ${data.error || `HTTP ${res.status}`}`);
                      }
                    } catch (err) {
                      console.error('Failed toggling security flag:', err);
                      setSettings(prev => ({
                        ...prev,
                        featureFlags: { ...prev.featureFlags, [sec.key]: isEnabled }
                      }));
                      alert('Network error while saving setting.');
                    }
                  };

                  return (
                    <div
                      key={sec.key}
                      className={`flex flex-col justify-between p-4 rounded-2xl border transition-all ${
                        isEnabled
                          ? 'bg-purple-500/[0.04] dark:bg-purple-500/[0.03] border-purple-500/30 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200/60 dark:border-white/5 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <div className="space-y-1 mb-3">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${sec.badgeColor}`}>
                            {sec.badge}
                          </span>
                          <span className={`text-[10px] font-black uppercase ${isEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                            {isEnabled ? '● Active' : '○ Inactive'}
                          </span>
                        </div>
                        <h4 className="font-bold text-xs text-slate-900 dark:text-white pt-1">{sec.title}</h4>
                        <p className="text-[10px] text-slate-400 leading-tight">{sec.desc}</p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/5">
                        <span className="text-[10px] font-bold text-slate-500">Status</span>
                        <button
                          type="button"
                          onClick={toggleSec}
                          className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors shrink-0 ${
                            isEnabled ? 'bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                          }`}
                        >
                          <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl space-y-4 shadow-sm md:col-span-2">
                <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-sm flex items-center justify-between">
                  <span>⚡ Master Feature Toggle Controls</span>
                  <span className="text-[10px] text-amber-500 font-bold uppercase">Real-Time Sync</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { key: 'livePageBuilder', title: 'Live Custom Page Builder', desc: 'Allow admins to create /page/[slug] live pages' },
                    { key: 'richTextPopup', title: 'Rich Text Popup Canvas', desc: 'Full-screen editor & table width resizer' },
                    { key: 'currentAffairsFilters', title: 'Dynamic Current Affairs', desc: 'Daily, Weekly, Monthly, Yearly compendiums' },
                    { key: 'youtubeAutoSync', title: 'YouTube Auto-Sync Engine', desc: 'Automated video sync from official channel' },
                    { title: 'Syllabus PDF In-App Previewer', key: 'pdfPreviewer', desc: 'Modal PDF reader overlay on syllabus' },
                    { title: 'Public User Registration', key: 'allowRegistration', desc: 'Enable student self-registration flow' }
                  ].map((feat) => {
                    const isEnabled = settings.featureFlags?.[feat.key] !== false;
                    const toggleFeature = async () => {
                      const nextVal = !isEnabled;
                      const updatedFlags = {
                        ...settings.featureFlags,
                        [feat.key]: nextVal
                      };
                      const updatedSettings = { ...settings, featureFlags: updatedFlags };
                      setSettings(prev => ({
                        ...prev,
                        featureFlags: { ...prev.featureFlags, [feat.key]: nextVal }
                      }));
                      try {
                        const res = await fetch(`${BACKEND_URL}/api/settings`, {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                          body: JSON.stringify(updatedSettings)
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok || data.success === false) {
                          setSettings(prev => ({
                            ...prev,
                            featureFlags: { ...prev.featureFlags, [feat.key]: isEnabled }
                          }));
                          alert(`Failed to update "${feat.title}": ${data.error || `HTTP ${res.status}`}`);
                        }
                      } catch (err) {
                        console.error('Failed toggling feature:', err);
                        setSettings(prev => ({
                          ...prev,
                          featureFlags: { ...prev.featureFlags, [feat.key]: isEnabled }
                        }));
                        alert('Network error while saving setting.');
                      }
                    };

                    return (
                      <div key={feat.key} className="flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-white/5 rounded-2xl">
                        <div className="space-y-0.5 pr-2">
                          <h4 className="font-bold text-xs text-slate-900 dark:text-white">{feat.title}</h4>
                          <p className="text-[10px] text-slate-400 leading-tight">{feat.desc}</p>
                        </div>
                        <button
                          type="button"
                          onClick={toggleFeature}
                          className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors shrink-0 ${isEnabled ? 'bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'}`}
                        >
                          <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* CBT & Prelims Examination Security & Engine Controls */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl space-y-4 shadow-sm md:col-span-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-4">
                  <div>
                    <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-base flex items-center gap-2">
                      <span>🛡️ CBT &amp; Prelims Exam Engine Master Controls</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Superadmin master switches for Web Camera Proctoring, Fullscreen Lock, Anti-Cheating, and Instant Score / Solutions Visibility.
                    </p>
                  </div>
                  <span className="px-3 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 w-fit">
                    ⚡ Live Exam Sync
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                  {[
                    {
                      key: 'cbtCameraProctoring',
                      title: '📷 AI Webcam Face Proctoring',
                      desc: 'Requires webcam stream & face presence tracking during test. (Default: OFF)',
                      defaultVal: false,
                      badge: 'Security',
                      badgeColor: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20'
                    },
                    {
                      key: 'cbtFullscreenEnforcement',
                      title: '🖥️ Strict Fullscreen Lock',
                      desc: 'Forces fullscreen browser mode & pauses test when exited. (Default: OFF)',
                      defaultVal: false,
                      badge: 'Anti-Cheat',
                      badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
                    },
                    {
                      key: 'cbtTabSwitchWarning',
                      title: '🔀 Tab Switch & Blur Monitor',
                      desc: 'Tracks window focus and issues security warnings on tab switch. (Default: OFF)',
                      defaultVal: false,
                      badge: 'Anti-Cheat',
                      badgeColor: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
                    },
                    {
                      key: 'cbtShowInstantResults',
                      title: '📊 Instant Score & Rank Card',
                      desc: 'Shows student their score, accuracy %, and rank analysis upon submit.',
                      defaultVal: true,
                      badge: 'Student UX',
                      badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                    },
                    {
                      key: 'cbtAllowSolutionReview',
                      title: '📖 Instant Solutions Review',
                      desc: 'Enables "Review Answers" to see full explanations & answer keys.',
                      defaultVal: true,
                      badge: 'Student UX',
                      badgeColor: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                    },
                    {
                      key: 'cbtBilingualToggle',
                      title: '🌐 Bilingual Language Switch',
                      desc: 'Allows student to toggle between Hindi & English during test.',
                      defaultVal: true,
                      badge: 'Exam Feature',
                      badgeColor: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20'
                    },
                    {
                      key: 'cbtWatermark',
                      title: '🛡️ Anti-Screenshot Watermark',
                      desc: 'Displays student name/roll watermark across CBT question canvas.',
                      defaultVal: true,
                      badge: 'Security',
                      badgeColor: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/20'
                    },
                    {
                      key: 'cbtCalculator',
                      title: '🧮 On-Screen Virtual Calculator',
                      desc: 'Provides on-screen calculator for numerical/CSAT test papers. (Default: OFF)',
                      defaultVal: false,
                      badge: 'Exam Feature',
                      badgeColor: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/20'
                    }
                  ].map((feat) => {
                    const isEnabled = feat.defaultVal === false
                      ? Boolean(settings.featureFlags?.[feat.key])
                      : settings.featureFlags?.[feat.key] !== false;

                    const toggleFeature = async () => {
                      const nextVal = !isEnabled;
                      const updatedFlags = {
                        ...settings.featureFlags,
                        [feat.key]: nextVal
                      };
                      const updatedSettings = { ...settings, featureFlags: updatedFlags };
                      setSettings(prev => ({
                        ...prev,
                        featureFlags: { ...prev.featureFlags, [feat.key]: nextVal }
                      }));
                      try {
                        const res = await fetch(`${BACKEND_URL}/api/settings`, {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                          body: JSON.stringify(updatedSettings)
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok || data.success === false) {
                          setSettings(prev => ({
                            ...prev,
                            featureFlags: { ...prev.featureFlags, [feat.key]: isEnabled }
                          }));
                          alert(`Failed to update "${feat.title}": ${data.error || `HTTP ${res.status}`}`);
                        }
                      } catch (err) {
                        console.error('Failed toggling feature:', err);
                        setSettings(prev => ({
                          ...prev,
                          featureFlags: { ...prev.featureFlags, [feat.key]: isEnabled }
                        }));
                        alert('Network error while saving setting.');
                      }
                    };

                    return (
                      <div
                        key={feat.key}
                        className={`flex flex-col justify-between p-4 rounded-2xl border transition-all ${
                          isEnabled
                            ? 'bg-amber-500/[0.04] dark:bg-amber-500/[0.03] border-amber-500/30 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200/60 dark:border-white/5 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <div className="space-y-1 mb-3">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${feat.badgeColor}`}>
                              {feat.badge}
                            </span>
                            <span className={`text-[10px] font-black uppercase ${isEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                              {isEnabled ? '● Active' : '○ Disabled'}
                            </span>
                          </div>
                          <h4 className="font-bold text-xs text-slate-900 dark:text-white pt-1">{feat.title}</h4>
                          <p className="text-[10px] text-slate-400 leading-tight">{feat.desc}</p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/5">
                          <span className="text-[10px] font-bold text-slate-500">Status</span>
                          <button
                            type="button"
                            onClick={toggleFeature}
                            className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors shrink-0 ${
                              isEnabled ? 'bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                            }`}
                          >
                            <div className="w-4 h-4 rounded-full bg-white shadow-md" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl space-y-4 shadow-sm">
                <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <span>🔑 Super Admin Passkeys</span>
                </h3>
                <div className="space-y-3 text-xs">
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-2xl space-y-1">
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">Super Admin Email</span>
                    <p className="font-mono font-bold text-slate-900 dark:text-white text-xs">superadmin@finalattempt.com</p>
                  </div>
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-2xl space-y-1">
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">Master Access Key</span>
                    <p className="font-mono font-bold text-slate-900 dark:text-white text-xs">SuperAdminSecret#2026</p>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl space-y-4 shadow-sm">
                <h3 className="font-heading font-extrabold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                  <span>🛡️ System Diagnostic & Overrides</span>
                </h3>
                <div className="space-y-3">
                  <button
                    onClick={fetchCMSData}
                    className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-2xl transition-all cursor-pointer"
                  >
                    🔄 Force Refresh All CMS Stores
                  </button>
                  <button
                    onClick={handleTriggerYoutubeSync}
                    className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-2xl transition-all cursor-pointer"
                  >
                    ▶️ Run Manual YouTube Sync
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: CONTACT */}
        {(activeTab as string) === 'Contact' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl shadow-sm">
              <div>
                <span className="text-xs font-bold text-amber-500 uppercase tracking-widest">Public Contact Info</span>
                <h2 className="text-xl font-heading font-extrabold text-slate-900 dark:text-white">Contact Page & Helpline CMS</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Manage Patna office address, contact numbers, email, hours, and map locations displayed on `/contact`.
                </p>
              </div>
              <a
                href="/contact"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold rounded-2xl text-xs cursor-pointer shadow-sm transition-all"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Preview /contact ↗</span>
              </a>
            </div>

            <form onSubmit={handleSaveSettings} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 sm:p-8 rounded-3xl space-y-6 shadow-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Contact Main Heading Title</label>
                  <input
                    type="text"
                    value={settings.contactTitle || ''}
                    onChange={(e) => setSettings({ ...settings, contactTitle: e.target.value })}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Admission Phone Helpline</label>
                  <input
                    type="text"
                    value={settings.contactPhone || ''}
                    onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Official Email Address</label>
                  <input
                    type="email"
                    value={settings.contactEmail || ''}
                    onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Working Hours</label>
                  <input
                    type="text"
                    value={settings.contactHours || ''}
                    onChange={(e) => setSettings({ ...settings, contactHours: e.target.value })}
                    className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Corporate Physical Address</label>
                <textarea
                  rows={2}
                  value={settings.contactAddress || ''}
                  onChange={(e) => setSettings({ ...settings, contactAddress: e.target.value })}
                  className="w-full px-4 py-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl outline-none text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs uppercase tracking-wider rounded-2xl shadow-md transition-all cursor-pointer"
              >
                💾 Save Contact Page Settings
              </button>
            </form>
          </div>
        )}


        {/* TAB: PYQ */}
        {(activeTab === 'PYQ' || (activeTab as string) === 'PYQs Manager') && (
          <div className="space-y-6">
            <PYQsManagerCMS />
          </div>
        )}

        {/* TAB: NCERT */}
        {activeTab === 'NCERT' && (
          <div className="space-y-6">
            <NCERTBooksManagerCMS />
          </div>
        )}


        {/* TAB: USEFUL DOCUMENTS */}
        {activeTab === 'Useful Documents' && (
          <NcertStyleResourceCMS
            pageSlug="useful-documents"
            pageTitle="Useful Documents"
            portalCategoryLabel="Useful Documents Console"
            portalDescription="Upload & manage consolidated reference documents, quick tables, notes, and study material."
            themeColor="rose"
            typeOptions={['Quick Tables', 'Formula Sheets', 'Economic Survey', 'Budget Summary', 'General', 'Guides & Notes']}
          />
        )}

        {/* TAB: VALUE ADDITION */}
        {activeTab === 'Value Addition' && (
          <NcertStyleResourceCMS
            pageSlug="value-added-mains"
            pageTitle="Value Added Materials — Mains"
            portalCategoryLabel="Value Addition Console"
            portalDescription="Manage Mains data booklets, SC judgments, case studies & Bihar state schemes."
            themeColor="cyan"
            typeOptions={['Mains Data', 'SC Judgments', 'Quotes & Intro', 'Bihar Schemes', 'General']}
          />
        )}

        {/* TAB: TOPPERS COPIES */}
        {activeTab === 'Toppers Copies' && (
          <NcertStyleResourceCMS
            pageSlug="toppers-copies"
            pageTitle="Toppers' Copies"
            portalCategoryLabel="Toppers Copies Console"
            portalDescription="Upload BPSC rankers evaluated GS & essay answer copies for student downloads."
            themeColor="blue"
            typeOptions={['69th BPSC Rankers', '68th BPSC Rankers', 'GS Paper 1 & 2', 'Essay Copies', 'General']}
          />
        )}

        {/* TAB: RAPID REVISION MATERIAL (RRM) */}
        {(activeTab === 'Rapid Revision' || activeTab === 'Quick Revision') && (
          <NcertStyleResourceCMS
            pageSlug="rapid-revision"
            pageTitle="Rapid Revision Material (RRM)"
            portalCategoryLabel="Rapid Revision Material (RRM) Console"
            portalDescription="Upload & manage high-yield consolidated revision modules, infographics, key concepts, and subject-wise notes."
            themeColor="amber"
            typeOptions={[
              'Polity and Governance',
              'History of Modern India',
              'State Special',
              'Geography',
              'Economics',
              'Ecology and Environment',
              'Indian Art and Culture',
              'Ancient and Medieval History',
              'General Studies Quick Modules'
            ]}
          />
        )}


        {/* TAB: CUSTOM PAGES (FALLBACK) */}
        {(activeTab as string) === 'Custom Pages' && (
          <div className="space-y-6">
            <CustomPagesCMS />
          </div>
        )}

        {/* TAB: MEDIA LIBRARY */}
        {activeTab === 'Media Library' && (
          <div className="space-y-6">
            <MediaDashboard />
          </div>
        )}

        {/* TAB: EXAMS & SYLLABUS */}
        {activeTab === 'Exams & Syllabus' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl shadow-xs">
              <div>
                <span className="text-xs font-bold text-amber-500 uppercase tracking-widest">Official Curriculum & Papers</span>
                <h2 className="text-xl font-heading font-extrabold text-slate-900 dark:text-white">Exams & Syllabus CMS</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Manage state exam syllabi, papers, stages, and select whether each item publishes to the English portal, Hindi portal, or both.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href="/syllabus-strategy"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-extrabold rounded-2xl text-xs cursor-pointer shadow-xs transition-all"
                  title="View English Syllabus Hub"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview /syllabus-strategy ↗</span>
                </a>
                <a
                  href="/syllabus-strategy-hindi"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-orange-500/10 hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 font-black rounded-2xl text-xs cursor-pointer shadow-xs transition-all border border-orange-500/30"
                  title="View Hindi Syllabus Hub"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview /syllabus-strategy-hindi ↗</span>
                </a>
              </div>
            </div>
            <SyllabusStrategyCMS defaultTab="exams" />
          </div>
        )}

        {/* TAB: STRATEGY CMS */}
        {((activeTab as string) === 'Strategy & Values' || (activeTab as string) === 'Strategy CMS') && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl shadow-xs">
              <div>
                <span className="text-xs font-bold text-amber-500 uppercase tracking-widest">Preparation & Strategy Guidance</span>
                <h2 className="text-xl font-heading font-extrabold text-slate-900 dark:text-white">Preparation & Strategy CMS</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Manage roadmap guides, booklists, and preparation strategies with independent English, Hindi, or shared publishing destinations.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href="/syllabus-strategy#strategy"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-extrabold rounded-2xl text-xs cursor-pointer shadow-xs transition-all"
                  title="View English Strategy Hub"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview English Strategy ↗</span>
                </a>
                <a
                  href="/syllabus-strategy-hindi#strategy"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-orange-500/10 hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 font-black rounded-2xl text-xs cursor-pointer shadow-xs transition-all border border-orange-500/30"
                  title="View Hindi Strategy Hub"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview Hindi Strategy ↗</span>
                </a>
              </div>
            </div>
            <SyllabusStrategyCMS defaultTab="strategy" />
          </div>
        )}
        {/* TAB: BLOGS CMS */}
        {activeTab === 'Blogs' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 rounded-3xl shadow-sm">
              <div>
                <span className="text-xs font-bold text-amber-500 uppercase tracking-widest">Editorial & Blog Posts</span>
                <h2 className="text-xl font-heading font-extrabold text-slate-900 dark:text-white">Blog Articles CMS Manager</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Create, update, and manage published articles, strategy posts, and BPSC preparation guides for `/blog`.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href="/blog"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-extrabold rounded-2xl text-xs cursor-pointer shadow-sm transition-all"
                  title="View English Blogs Page"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview /blog ↗</span>
                </a>
                <a
                  href="/blog-hindi"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-orange-500/10 hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 font-black rounded-2xl text-xs cursor-pointer shadow-sm transition-all border border-orange-500/30"
                  title="View Hindi Blogs Page"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview /blog-hindi ↗</span>
                </a>
                <Link
                  href="/blog/editor"
                  target="_blank"
                  className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950 font-black rounded-2xl text-xs cursor-pointer shadow-sm transition-all"
                  title="Open Dedicated Full-Screen Blog Editor"
                >
                  <span>Advanced Editor ↗</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setBlogForm({
                      id: '',
                      title: '',
                      title_hi: '',
                      publishDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
                      readTime: 'Bilingual • 2 Hours',
                      category: 'Exam Paper',
                      content: '',
                      content_hi: '',
                      imageUrl: '',
                      seoTitle: '',
                      seoKeywords: '',
                      seoDescription: '',
                      blurb: 'Attempt this interactive exam paper online with live timer, answer key, and All-UP/India student leaderboard.',
                      blurb_hi: 'लाइव टाइमर, उत्तर-कुंजी और लीडरबोर्ड के साथ यह इंटरैक्टिव पेपर ऑनलाइन हल करें।',
                      publish_target: 'both',
                      language: 'bilingual',
                      customHtml: ''
                    });
                    setActiveModal({ type: 'add' });
                  }}
                  className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl text-xs cursor-pointer shadow-md transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Upload Exam HTML Page</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBlogForm({
                      id: '',
                      title: '',
                      title_hi: '',
                      publishDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
                      readTime: '5 min read',
                      category: 'Strategy',
                      content: '',
                      content_hi: '',
                      imageUrl: '',
                      seoTitle: '',
                      seoKeywords: '',
                      seoDescription: '',
                      blurb: '',
                      blurb_hi: '',
                      publish_target: 'both',
                      language: 'en',
                      customHtml: ''
                    });
                    setActiveModal({ type: 'add' });
                  }}
                  className="flex items-center gap-1.5 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-2xl text-xs cursor-pointer shadow-md transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Blog Post</span>
                </button>
              </div>
            </div>

            {/* Blogs Header with Filter Pills */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              {/* Publish Destination Filter Pills */}
              <div className="flex flex-wrap items-center gap-2 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-2xl border border-slate-200 dark:border-white/10">
                <span className="text-[10px] font-black uppercase text-slate-400 px-2">Destination Filter:</span>
                {[
                  { id: 'all', label: 'All Articles' },
                  { id: 'exam-html', label: 'Exam HTML Boxes' },
                  { id: 'english', label: 'English Page Only' },
                  { id: 'hindi', label: 'Hindi Page Only' },
                  { id: 'both', label: 'Both Hubs' }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBlogTargetFilter(tab.id as 'all' | 'english' | 'hindi' | 'both' | 'exam-html')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                      blogTargetFilter === tab.id
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Blogs Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 overflow-hidden rounded-3xl shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-white/10 font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[10px]">
                      <th className="p-4">Article Title</th>
                      <th className="p-4">Category</th>
                      <th className="p-4">Publish Target Page</th>
                      <th className="p-4">Language Track</th>
                      <th className="p-4">Publish Date</th>
                      <th className="p-4">Read Time</th>
                      <th className="p-4">Cover Image</th>
                      <th className="p-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {blogsList.filter(b => {
                      if (blogTargetFilter === 'exam-html') return Boolean(b.customHtml && b.customHtml.trim());
                      const target = b.publish_target || b.publishTarget || 'both';
                      if (blogTargetFilter === 'all') return true;
                      return target === blogTargetFilter;
                    }).length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-12 text-center text-slate-400 text-xs">
                          No blog posts found for this destination filter. Click <strong>&quot;Create New Blog Post&quot;</strong> above to publish an article.
                        </td>
                      </tr>
                    ) : (
                      blogsList
                        .filter(b => {
                          if (blogTargetFilter === 'exam-html') return Boolean(b.customHtml && b.customHtml.trim());
                          const target = b.publish_target || b.publishTarget || 'both';
                          if (blogTargetFilter === 'all') return true;
                          return target === blogTargetFilter;
                        })
                        .map((blog, idx) => {
                          const isBilingual = blog.language === 'bilingual' || (Boolean(blog.title_hi) && Boolean(blog.title));
                          const isHindi = blog.language === 'hi';
                          const targetPage = blog.publish_target || blog.publishTarget || 'both';
                          const hasExamHtml = Boolean(blog.customHtml && blog.customHtml.trim());
                          return (
                            <tr key={blog.id || idx} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="p-4 max-w-sm">
                                <div className="flex items-center gap-2">
                                  <div className="font-extrabold text-slate-900 dark:text-white line-clamp-1">{blog.title}</div>
                                  {hasExamHtml && (
                                    <span className="shrink-0 px-2 py-0.5 rounded-md text-[9px] font-black uppercase bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
                                      Exam HTML Box
                                    </span>
                                  )}
                                </div>
                                {blog.title_hi && <div className="text-[10px] text-amber-500 font-bold line-clamp-1 mt-0.5"><span className="text-[9px] uppercase px-1 py-0.2 rounded bg-amber-500/10 border border-amber-500/20 mr-1">Hindi</span>{blog.title_hi}</div>}
                                {blog.blurb && <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{blog.blurb}</div>}
                              </td>
                              <td className="p-4">
                                <span className="px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                                  {blog.category || 'General'}
                                </span>
                              </td>
                              <td className="p-4">
                                {targetPage === 'english' ? (
                                  <span className="px-2.5 py-1 rounded-xl text-[10px] font-black bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                                    English Page Only
                                  </span>
                                ) : targetPage === 'hindi' ? (
                                  <span className="px-2.5 py-1 rounded-xl text-[10px] font-black bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/30">
                                    Hindi Page Only
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-xl text-[10px] font-black bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                    🌐 Both Pages
                                  </span>
                                )}
                              </td>
                            <td className="p-4">
                              {isBilingual ? (
                                <span className="px-2 py-1 rounded-xl text-[10px] font-black bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                  🌐 Bilingual (Both)
                                </span>
                              ) : isHindi ? (
                                <span className="px-2 py-1 rounded-xl text-[10px] font-black bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/30">
                                  Hindi Primary
                                </span>
                              ) : (
                                <span className="px-2 py-1 rounded-xl text-[10px] font-black bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                                  EN (AI Hindi)
                                </span>
                              )}
                            </td>
                            <td className="p-4 font-mono text-slate-600 dark:text-slate-300 text-[11px]">{blog.publishDate}</td>
                          <td className="p-4 text-slate-500 dark:text-slate-400 text-[11px]">{blog.readTime}</td>
                          <td className="p-4">
                            {blog.imageUrl ? (
                              <img src={blog.imageUrl} alt={blog.title} className="w-12 h-8 rounded-lg object-cover border border-slate-200 dark:border-white/10" />
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">No image</span>
                            )}
                          </td>
                          <td className="p-4">
                            <div className="flex items-center gap-2">
                              <a
                                href={targetPage === 'hindi' ? `/blog-hindi` : `/blog/${blog.slug || blog.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-2 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 rounded-xl font-bold transition-all cursor-pointer border border-blue-500/20"
                                title={targetPage === 'hindi' ? 'Open in Hindi Portal (/blog-hindi)' : 'Open in Blog Portal (/blog)'}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  setBlogForm({ ...blog });
                                  setBlogLangTab((blog.publish_target || blog.publishTarget) === 'hindi' ? 'hi' : 'en');
                                  setActiveModal({ type: 'edit', index: idx });
                                }}
                                className="p-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl font-bold transition-all cursor-pointer border border-amber-500/20"
                                title="Edit Article"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteBlog(blog.id)}
                                className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 rounded-xl font-bold transition-all cursor-pointer border border-red-500/20"
                                title="Delete Article"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        {/* TAB 3: LEADS */}
        {activeTab === 'Leads' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-5 rounded-3xl shadow-xs">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Leads & Student Enquiries</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Direct admissions pipeline with 1-click WhatsApp counseling & follow-ups.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (leadsList.length === 0) {
                      alert('No leads to export.');
                      return;
                    }
                    const csvContent = "data:text/csv;charset=utf-8," 
                      + ["Name,Mobile,Email,Target Exam,Status,Date"]
                      .concat(leadsList.map(l => `"${l.fullName}","${l.mobile}","${l.email || ''}","${l.targetExam}","${l.status}","${l.createdAt}"`))
                      .join("\n");
                    const encodedUri = encodeURI(csvContent);
                    const link = document.createElement("a");
                    link.setAttribute("href", encodedUri);
                    link.setAttribute("download", `finalattempt_leads_${new Date().toISOString().split('T')[0]}.csv`);
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-all shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 overflow-hidden rounded-3xl shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-white/10 font-bold text-slate-700 dark:text-slate-300">
                      <th className="p-4">Name</th>
                      <th className="p-4">Mobile & Quick Contact</th>
                      <th className="p-4">Email</th>
                      <th className="p-4">Target Exam</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Created Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leadsList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-500">
                          No leads captured yet.
                        </td>
                      </tr>
                    ) : (
                      leadsList.map((lead) => {
                        const cleanPhone = (lead.mobile || '').replace(/[^0-9]/g, '');
                        const waNumber = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
                        const waMessage = encodeURIComponent(`Namaste ${lead.fullName}, thank you for contacting Final Attempt regarding ${lead.targetExam}. How can our counseling team assist you today?`);

                        return (
                          <tr key={lead.id} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50/50 dark:hover:bg-white/[0.02]">
                            <td className="p-4 font-bold text-slate-900 dark:text-white">{lead.fullName}</td>
                            <td className="p-4">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{lead.mobile}</span>
                                {cleanPhone && (
                                  <a
                                    href={`https://wa.me/${waNumber}?text=${waMessage}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="p-1 px-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 transition-colors"
                                    title="Open WhatsApp chat with prefilled message"
                                  >
                                    <span>WhatsApp</span>
                                    <ArrowUpRight className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            </td>
                            <td className="p-4 text-slate-500 dark:text-slate-400">{lead.email || '-'}</td>
                            <td className="p-4 font-medium text-blue-600 dark:text-blue-400">{lead.targetExam}</td>
                            <td className="p-4">
                              <span className="px-2.5 py-0.5 border text-[9px] font-bold uppercase tracking-wider bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 rounded-full border-blue-200 dark:border-blue-500/20">
                                {lead.status}
                              </span>
                            </td>
                            <td className="p-4 text-slate-400 font-medium">{new Date(lead.createdAt).toLocaleDateString('en-IN')}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        {(activeTab === 'Users' || (activeTab as string) === 'Students') && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-white/70 backdrop-blur-md p-5 rounded-3xl border border-slate-200 shadow-xs">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">User Directory & Platform Accounts</h3>
                <p className="text-[10px] text-slate-500 font-medium">Manage student course enrollments, faculty credentials, and administrator roles.</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-xl">
                  Total Users: {usersList.length}
                </span>
                <button
                  type="button"
                  onClick={handleExportStudentsCSV}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="Export Students & Roll Numbers Master CSV"
                >
                  <Download className="w-3.5 h-3.5 text-amber-500" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  disabled={isAssigningRolls}
                  onClick={handleAutoAssignRollNumbers}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-slate-950 font-extrabold text-[11px] rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="Auto-assign sequential roll numbers to all unassigned students"
                >
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>{isAssigningRolls ? 'Assigning...' : 'Auto-Assign Rolls'}</span>
                </button>
              </div>
            </div>

            {/* Role Filter Tabs */}
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              {[
                { id: 'all', label: 'All Accounts', icon: Users, count: usersList.length },
                { id: 'student', label: 'Students', icon: GraduationCap, count: usersList.filter(u => u.role === 'student' || !u.role).length },
                { id: 'faculty', label: 'Faculty', icon: UserCheck, count: usersList.filter(u => u.role === 'faculty').length },
                { id: 'admin', label: 'Administrators', icon: ShieldCheck, count: usersList.filter(u => u.role === 'admin').length },
              ].map(tab => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setUserRoleFilter(tab.id as 'all' | 'student' | 'faculty' | 'admin')}
                    className={`px-4 py-2 text-xs font-bold rounded-2xl transition-all flex items-center gap-1.5 ${
                      userRoleFilter === tab.id
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    <span className="opacity-70 text-[10px]">({tab.count})</span>
                  </button>
                );
              })}
            </div>

            <div className="bg-white border border-slate-200 overflow-hidden rounded-3xl shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                      <th className="p-4">User Info</th>
                      <th className="p-4">Roll Number</th>
                      <th className="p-4">Mobile & Email</th>
                      <th className="p-4">Target Exam</th>
                      <th className="p-4">Course Enrolled</th>
                      <th className="p-4">Batch</th>
                      <th className="p-4">Payment ID & Status</th>
                      <th className="p-4">Amount</th>
                      <th className="p-4">Role</th>
                      <th className="p-4">Account Status</th>
                      <th className="p-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersList.filter(u => {
                      if (userRoleFilter === 'student') return u.role === 'student' || !u.role;
                      if (userRoleFilter === 'faculty') return u.role === 'faculty';
                      if (userRoleFilter === 'admin') return u.role === 'admin';
                      return true;
                    }).length === 0 ? (
                      <tr>
                        <td colSpan={11} className="p-8 text-center text-slate-400 text-xs">No accounts found for selected filter.</td>
                      </tr>
                    ) : (
                      usersList.filter(u => {
                        if (userRoleFilter === 'student') return u.role === 'student' || !u.role;
                        if (userRoleFilter === 'faculty') return u.role === 'faculty';
                        if (userRoleFilter === 'admin') return u.role === 'admin';
                        return true;
                      }).map((user) => {
                        const hasEnrollments = user.enrollments && user.enrollments.length > 0;
                        const isStudent = user.role === 'student' || !user.role;
                        return (
                          <tr
                            key={user.id}
                            className="border-b border-slate-100 hover:bg-amber-500/5 transition-colors cursor-pointer"
                            onClick={() => {
                              setSelectedUserModal(user);
                              setEditUserForm({ ...user });
                            }}
                          >
                            {/* User Info */}
                            <td className="p-4">
                              <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                                <span>{user.fullName}</span>
                                {user.role === 'admin' && <span className="text-[10px]">👑</span>}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5">ID: {user.id.slice(0, 8)}...</div>
                              <div className="mt-1">
                                <span className={`inline-block px-2 py-0.5 rounded-md text-[9px] font-bold uppercase ${
                                  user.role === 'admin' ? 'bg-purple-100 text-purple-700 border border-purple-200' :
                                  user.role === 'faculty' ? 'bg-blue-100 text-blue-700 border border-blue-200' : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}>
                                  {user.role}
                                </span>
                              </div>
                            </td>

                            {/* Roll Number */}
                            <td className="p-4">
                              {user.rollNumber ? (
                                <span className="inline-flex items-center gap-1 font-mono font-bold text-xs text-amber-900 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-lg">
                                  <span>🎓</span>
                                  <span>{user.rollNumber}</span>
                                </span>
                              ) : isStudent ? (
                                <span className="text-[10px] text-rose-500 font-semibold bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
                                  Unassigned
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[10px] italic">N/A</span>
                              )}
                            </td>

                            {/* Mobile & Email */}
                            <td className="p-4">
                              <div className="font-mono text-slate-900 font-semibold">{user.mobile || '-'}</div>
                              <div className="text-[10px] text-slate-500">{user.email}</div>
                            </td>

                            {/* Target Exam (Only relevant for Students) */}
                            <td className="p-4">
                              {isStudent ? (
                                <span className="font-medium text-slate-700">{user.targetExam || 'General BPSC'}</span>
                              ) : (
                                <span className="text-slate-400 text-[11px] italic">N/A ({user.role.toUpperCase()})</span>
                              )}
                            </td>

                            {/* Course Enrolled */}
                            <td className="p-4">
                              {hasEnrollments ? (
                                <div className="space-y-1">
                                  {user.enrollments!.map((enr, i) => (
                                    <div key={i} className="font-bold text-blue-700 text-xs">
                                      {enr.courseTitle}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-400 text-[11px] italic">Not Enrolled Yet</span>
                              )}
                            </td>

                            {/* Batch */}
                            <td className="p-4">
                              {hasEnrollments ? (
                                <div className="space-y-1">
                                  {user.enrollments!.map((enr, i) => (
                                    <span key={i} className="inline-block px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-md text-[10px] font-semibold">
                                      {enr.batch}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-400 text-[11px]">-</span>
                              )}
                            </td>

                            {/* Payment ID & Status */}
                            <td className="p-4">
                              {hasEnrollments ? (
                                <div className="space-y-1">
                                  {user.enrollments!.map((enr, i) => (
                                    <div key={i}>
                                      <div className="font-mono text-[10px] font-semibold text-slate-800">{enr.paymentOrderId}</div>
                                      <span className={`inline-block px-2 py-0.2 rounded-full text-[9px] font-bold uppercase mt-0.5 ${
                                        enr.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                                        enr.paymentStatus === 'pending' ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                                        'bg-slate-100 text-slate-600'
                                      }`}>
                                        {enr.paymentStatus}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-400 text-[11px]">-</span>
                              )}
                            </td>

                            {/* Amount Paid */}
                            <td className="p-4">
                              {hasEnrollments ? (
                                <div className="space-y-1 font-mono font-bold text-slate-900">
                                  {user.enrollments!.map((enr, i) => (
                                    <div key={i}>
                                      {enr.amountPaid ? `₹${(enr.amountPaid / (enr.amountPaid > 10000 ? 100 : 1)).toLocaleString('en-IN')}` : '₹0 (Free)'}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-400 text-[11px]">-</span>
                              )}
                            </td>

                            {/* Role Column with Instant Selector Dropdown */}
                            <td className="p-4" onClick={(e) => e.stopPropagation()}>
                              <select
                                value={user.role || 'student'}
                                onChange={async (e) => {
                                  const newRole = e.target.value as 'student' | 'faculty' | 'admin';
                                  try {
                                    const res = await fetch(`${BACKEND_URL}/api/auth/users/${user.id}/role`, {
                                      method: 'PUT',
                                      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                                      body: JSON.stringify({ role: newRole })
                                    });
                                    const data = await res.json();
                                    if (data.success) {
                                      setUsersList(prev => prev.map(u => u.id === user.id ? { ...u, role: newRole } : u));
                                      alert(`User ${user.fullName}'s role updated to ${newRole.toUpperCase()}!`);
                                    } else {
                                      alert(`Failed to update role: ${data.error || 'Unknown error'}`);
                                    }
                                  } catch (err) {
                                    console.error('Role update error:', err);
                                    alert('Failed to connect to backend server.');
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-xl text-[10px] font-extrabold uppercase outline-none cursor-pointer border shadow-2xs ${
                                  user.role === 'admin'
                                    ? 'bg-purple-50 text-purple-700 border-purple-300 hover:bg-purple-100'
                                    : user.role === 'faculty'
                                    ? 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100'
                                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                <option value="student">🎓 Student</option>
                                <option value="faculty">👨‍🏫 Faculty</option>
                                <option value="admin">👑 Admin</option>
                              </select>
                            </td>

                            {/* Account Status Toggle */}
                            <td className="p-4" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={async () => {
                                  const newStatus = !user.isActive;
                                  await fetch(`${BACKEND_URL}/api/auth/users/${user.id}/status`, {
                                    method: 'PUT',
                                    headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                                    body: JSON.stringify({ isActive: newStatus })
                                  });
                                  setUsersList(prev => prev.map(u => u.id === user.id ? { ...u, isActive: newStatus } : u));
                                }}
                                className={`px-3 py-1 rounded-xl text-[10px] font-bold transition-all cursor-pointer border ${
                                  user.isActive
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                }`}
                              >
                                {user.isActive ? 'Active' : 'Suspended'}
                              </button>
                            </td>

                            {/* Actions Button */}
                            <td className="p-4" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-1.5">
                                {isStudent && (
                                  <button
                                    onClick={async () => {
                                      try {
                                        const res = await fetch(`${BACKEND_URL}/api/lms/admin/students/${user.id}/attempts`, {
                                          headers: { ...getAdminAuthHeaders() }
                                        });
                                        const data = await res.json();
                                        if (data.success) {
                                          type StudentAttempt = { quizTitle?: string; setCode?: string; score?: number; maxScore?: number; passed?: boolean; submittedAt?: string };
                                          alert(`📊 Performance Breakdown for ${user.fullName}:\n\nTotal Quiz Attempts: ${data.data.length}\nPassed: ${data.data.filter((a: StudentAttempt) => a.passed).length}\n\nRecent Tests:\n` + 
                                            data.data.slice(0, 5).map((a: StudentAttempt, i: number) => 
                                              `${i + 1}. ${a.quizTitle || 'Mock Test'} [${a.setCode || 'SET-A'}]: Score ${a.score}/${a.maxScore} (${a.passed ? 'PASSED' : 'FAILED'}) on ${a.submittedAt ? new Date(a.submittedAt).toLocaleDateString('en-IN') : 'N/A'}`
                                            ).join('\n'));
                                        }
                                      } catch {
                                        alert('Failed to load performance metrics for this student.');
                                      }
                                    }}
                                    className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-extrabold rounded-xl transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                                    title="View Student Test Performance"
                                  >
                                    <Award className="w-3 h-3" />
                                    <span>Perf</span>
                                  </button>
                                )}
                                <button
                                  onClick={() => {
                                    setSelectedUserModal(user);
                                    setEditUserForm({ ...user });
                                  }}
                                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-[10px] font-extrabold rounded-xl transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: CURRENT AFFAIRS (UNIFIED & FEATURE-RICH) */}
        {activeTab === 'Current Affairs' && (
          <div className="space-y-6">
            {/* Sub-tabs Selector */}
            <div className="flex flex-wrap gap-2 bg-slate-100/85 dark:bg-white/[0.02] p-1.5 rounded-2xl max-w-2xl">
              <button
                type="button"
                onClick={() => setCaSubTab('daily')}
                className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  caSubTab === 'daily'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                📅 Daily Editions
              </button>
              <button
                type="button"
                onClick={() => setCaSubTab('aggregation')}
                className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  caSubTab === 'aggregation'
                    ? 'bg-amber-500 text-slate-950 shadow-md font-black'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                ⚡ Content Aggregator (Weekly, Monthly, Yearly)
              </button>
              <button
                type="button"
                onClick={() => setCaSubTab('mains')}
                className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  caSubTab === 'mains'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                🌐 Topic Articles
              </button>
            </div>

            {caSubTab === 'daily' ? (
              <div className="space-y-6 animate-in fade-in duration-200">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Current Affairs</h3>
                    <p className="text-[10px] text-slate-500 font-medium">Manage daily, weekly, monthly and yearly current affairs updates for English and Hindi students.</p>
                  </div>
                  
                  {/* Language & Target Destination Filter Pills */}
                  <div className="flex flex-wrap items-center gap-2 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-2xl border border-slate-200 dark:border-white/10">
                    <span className="text-[10px] font-black uppercase text-slate-400 px-2">Target Filter:</span>
                    {[
                      { id: 'all', label: 'All Editions' },
                      { id: 'english', label: 'English Only' },
                      { id: 'hindi', label: 'Hindi Only (हिन्दी)' },
                      { id: 'both', label: 'Both / Bilingual' }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCaEditionTargetFilter(tab.id as 'all' | 'english' | 'hindi' | 'both')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                          caEditionTargetFilter === tab.id
                            ? 'bg-amber-500 text-slate-950 shadow-sm'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 items-center">
                    <input
                      type="date"
                      value={autoDraftDate}
                      max={new Date().toLocaleDateString('en-CA')}
                      onChange={(e) => setAutoDraftDate(e.target.value)}
                      disabled={isAutoGeneratingNews}
                      title="Date to auto-draft news for (pick an earlier date to fill a missed day)"
                      className="px-3 py-2 bg-white dark:bg-slate-800 border border-emerald-500/40 rounded-xl text-slate-900 dark:text-white text-xs font-bold outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      disabled={isAutoGeneratingNews || !autoDraftDate}
                      onClick={async () => {
                        const today = new Date().toLocaleDateString('en-CA');
                        const isPast = autoDraftDate < today;
                        if (!confirm(`Fetch ${isPast ? `the ${autoDraftDate}` : "today's"} news from PIB, All India Radio, The Hindu & Indian Express and add AI-drafted articles to the ${autoDraftDate} edition?\n\nExisting articles of that date are kept. New articles are saved as DRAFT for your review.${isPast ? '\n\nFor past dates only headlines are available, so check the facts before publishing.' : ''}`)) return;
                        setIsAutoGeneratingNews(true);
                        try {
                          const res = await db.autoGenerateDailyCurrentAffairs(autoDraftDate);
                          if (res.success && res.data) {
                            const draftCount = (res.data.articles || []).filter(a => a.publishStatus === 'DRAFT').length;
                            alert(`🎉 ${draftCount} draft article(s) ready in the ${res.data.publishDate} edition.\n\nReview or edit them, then click 'Approve & Publish Live' to make them visible to students.`);
                            const list = await db.getDynamicCurrentAffairsEditions(true);
                            setDynamicEditionsList(list);
                            setEditingEdition(res.data);
                            setIsEditionModalOpen(true);
                          } else {
                            alert(`Auto-draft failed: ${res.error || 'Server error'}`);
                          }
                        } catch (err: unknown) {
                          const errMsg = err instanceof Error ? err.message : String(err);
                          alert(`Error: ${errMsg}`);
                        } finally {
                          setIsAutoGeneratingNews(false);
                        }
                      }}
                      className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black rounded-2xl text-xs shadow-md cursor-pointer transition-all hover:scale-102 disabled:opacity-50"
                    >
                      {isAutoGeneratingNews ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Drafting {autoDraftDate} news (1–3 min)...</span>
                        </>
                      ) : (
                        <>
                          <Flame className="w-4 h-4" />
                          <span>⚡ Auto-Draft News (PIB + AIR + Hindu + IE)</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsClaudeImportOpen(true)}
                      className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-black rounded-2xl text-xs shadow-md cursor-pointer transition-all hover:scale-102"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>🤖 Import from Claude AI</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditingEdition({ id: '', publishDate: new Date().toLocaleDateString('en-CA'), summary: 'Daily Edition', publish_target: 'both', articles: [] });
                        setIsEditionModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl text-xs shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Daily Edition</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditingEdition({ id: '', publishDate: new Date().toLocaleDateString('en-CA'), summary: 'Weekly Edition', publish_target: 'both', articles: [] });
                        setIsEditionModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl text-xs shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Weekly Edition</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditingEdition({ id: '', publishDate: new Date().toLocaleDateString('en-CA'), summary: 'Monthly Edition', publish_target: 'both', articles: [] });
                        setIsEditionModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Monthly Edition</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditingEdition({ id: '', publishDate: new Date().toLocaleDateString('en-CA'), summary: 'Yearly Edition', publish_target: 'both', articles: [] });
                        setIsEditionModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-2xl text-xs shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Yearly Edition</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {dynamicEditionsList.filter(ed => {
                    const target = ed.publish_target || 'both';
                    if (caEditionTargetFilter === 'all') return true;
                    return target === caEditionTargetFilter;
                  }).map((ed, idx) => {
                    const target = ed.publish_target || 'both';
                    const natCount = ed.articles?.filter(a => a.category === 'NATIONAL').length || 0;
                    const intCount = ed.articles?.filter(a => a.category === 'INTERNATIONAL').length || 0;
                    const bihCount = ed.articles?.filter(a => a.category === 'BIHAR').length || 0;

                    const uniqueKey = ed.id || ed.publishDate || `edition-${idx}`;
                    const isDraft = Boolean(ed.articles?.some(a => a.publishStatus === 'DRAFT') || (ed.articles?.length && ed.articles.every(a => a.publishStatus !== 'PUBLISHED')));

                    return (
                      <div key={uniqueKey} className={`p-5 bg-white dark:bg-slate-900/40 border rounded-3xl shadow-sm flex flex-col justify-between space-y-4 ${
                        isDraft ? 'border-amber-500/40 dark:border-amber-500/30 ring-1 ring-amber-500/20' : 'border-slate-200 dark:border-white/[0.06]'
                      }`}>
                        <div className="space-y-2">
                          <div className="flex justify-between items-center text-[10px] font-bold text-slate-400">
                            <div className="flex items-center gap-1.5">
                              <span>DATE: {ed.publishDate}</span>
                              {isDraft ? (
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 border border-amber-500/20">
                                  🟡 Draft (Needs Review)
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                                  🟢 Published Live
                                </span>
                              )}
                            </div>
                            <span className="text-amber-500">{ed.articles?.length || 0} ARTICLES</span>
                          </div>
                          <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">Daily Edition Summary</h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">{ed.summary || 'No summary overview provided.'}</p>

                          <div className="flex gap-2 pt-2 text-[10px] font-semibold text-slate-500">
                            <span className="bg-amber-500/5 text-amber-600 px-2 py-0.5 rounded-lg">Nat ({natCount})</span>
                            <span className="bg-indigo-500/5 text-indigo-600 px-2 py-0.5 rounded-lg">Int ({intCount})</span>
                            <span className="bg-emerald-500/5 text-emerald-600 px-2 py-0.5 rounded-lg">Bihar ({bihCount})</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 border-t border-slate-50 dark:border-white/[0.02] pt-4 mt-2">
                          {isDraft && (
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await db.publishDynamicCurrentAffairsEdition(ed.id);
                                if (ok) {
                                  alert(`🎉 Edition for ${ed.publishDate} Approved & Published Live to students!`);
                                  const list = await db.getDynamicCurrentAffairsEditions(true);
                                  setDynamicEditionsList(list);
                                } else {
                                  alert('Failed to publish edition.');
                                }
                              }}
                              className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs cursor-pointer flex items-center justify-center gap-1.5 shadow-sm transition-all"
                              title="1-Click Approve and Publish to Live Site"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Approve &amp; Publish Live</span>
                            </button>
                          )}
                          <a
                            href={target === 'hindi' ? '/current-affairs-hindi' : `/current-affairs/daily?date=${ed.publishDate}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 border border-blue-200 dark:border-blue-900/40 rounded-xl hover:bg-blue-50 text-blue-600 dark:text-blue-400 font-bold text-xs cursor-pointer flex justify-center items-center"
                            title={target === 'hindi' ? 'View in Hindi Portal (/current-affairs-hindi)' : 'View in Current Affairs (/current-affairs)'}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            onClick={() => {
                              setEditingEdition(ed);
                              setIsEditionModalOpen(true);
                            }}
                            className="flex-1 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer flex justify-center items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit Edition</span>
                          </button>
                          <button
                            onClick={() => handleDeleteDynamicEdition(ed.id)}
                            className="p-2 border border-red-150 rounded-xl hover:bg-red-500 hover:text-white text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : caSubTab === 'aggregation' ? (
              <div className="space-y-8 animate-in fade-in duration-200">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50 dark:bg-slate-900/60 p-6 rounded-3xl border border-slate-200 dark:border-white/10">
                  <div>
                    <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest bg-amber-500/10 px-2.5 py-1 rounded-md border border-amber-500/20">
                      Automated Content Aggregator
                    </span>
                    <h3 className="text-xl font-heading font-black text-slate-900 dark:text-white mt-1">
                      Combine Daily Current Affairs into Compilations
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Daily articles remain the canonical source of truth. Aggregation combines existing daily records without duplicating articles. Re-running updates existing compilations cleanly.
                    </p>
                  </div>
                </div>

                {/* Aggregation Feedback Message */}
                {aggregationMsg && (
                  <div className={`p-4 rounded-2xl border text-xs font-bold flex items-center justify-between gap-4 ${
                    aggregationMsg.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                      : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                  }`}>
                    <span>{aggregationMsg.text}</span>
                    <button onClick={() => setAggregationMsg(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">✕</button>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  
                  {/* 1. WEEKLY AGGREGATION CARD */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl p-6 flex flex-col justify-between space-y-6 shadow-sm hover:border-amber-500/40 transition-all">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase text-amber-600 bg-amber-500/10 px-3 py-1 rounded-xl">
                          1. Weekly Compilation
                        </span>
                        <span className="text-[10px] font-bold text-slate-400">Custom Date Range</span>
                      </div>

                      <h4 className="font-heading font-black text-base text-slate-900 dark:text-white">
                        Combine Weekly Current Affairs
                      </h4>

                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Select any valid date range (e.g. 10 Aug → 16 Aug). All published daily articles in this span will be gathered.
                      </p>

                      <div className="space-y-3 pt-2">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">From Date</label>
                          <input
                            type="date"
                            required
                            value={weeklyFromDate}
                            onChange={e => setWeeklyFromDate(e.target.value)}
                            className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-amber-500"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">To Date</label>
                          <input
                            type="date"
                            required
                            value={weeklyToDate}
                            onChange={e => setWeeklyToDate(e.target.value)}
                            className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={handlePreviewWeekly}
                      className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-2xl text-xs uppercase tracking-wider shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Preview Weekly Aggregation</span>
                    </button>
                  </div>

                  {/* 2. MONTHLY AGGREGATION CARD */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl p-6 flex flex-col justify-between space-y-6 shadow-sm hover:border-emerald-500/40 transition-all">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase text-emerald-600 bg-emerald-500/10 px-3 py-1 rounded-xl">
                          2. Monthly Compilation
                        </span>
                        <span className="text-[10px] font-bold text-slate-400">Strict Calendar Month</span>
                      </div>

                      <h4 className="font-heading font-black text-base text-slate-900 dark:text-white">
                        Combine Monthly Current Affairs
                      </h4>

                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Select Month & Year. Automatically resolves to 1st calendar day through last calendar day of the month.
                      </p>

                      <div className="space-y-3 pt-2">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Year</label>
                          <select
                            value={monthlyYear}
                            onChange={e => setMonthlyYear(e.target.value)}
                            className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500 font-bold"
                          >
                            {['2026', '2025', '2024'].map(yr => (
                              <option key={yr} value={yr}>{yr}</option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Month</label>
                          <select
                            value={monthlyMonth}
                            onChange={e => setMonthlyMonth(e.target.value)}
                            className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500 font-bold"
                          >
                            {[
                              { code: '01', name: 'January' }, { code: '02', name: 'February' },
                              { code: '03', name: 'March' }, { code: '04', name: 'April' },
                              { code: '05', name: 'May' }, { code: '06', name: 'June' },
                              { code: '07', name: 'July' }, { code: '08', name: 'August' },
                              { code: '09', name: 'September' }, { code: '10', name: 'October' },
                              { code: '11', name: 'November' }, { code: '12', name: 'December' }
                            ].map(m => (
                              <option key={m.code} value={m.code}>{m.name}</option>
                            ))}
                          </select>
                        </div>

                        <div className="p-3 bg-emerald-500/5 border border-emerald-500/20 rounded-xl text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                          Resolved: {monthlyYear}-{monthlyMonth}-01 → {monthlyYear}-{monthlyMonth}-{new Date(parseInt(monthlyYear, 10), parseInt(monthlyMonth, 10), 0).getDate()}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={handlePreviewMonthly}
                      className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black rounded-2xl text-xs uppercase tracking-wider shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Preview Monthly Aggregation</span>
                    </button>
                  </div>

                  {/* 3. YEARLY AGGREGATION CARD */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl p-6 flex flex-col justify-between space-y-6 shadow-sm hover:border-indigo-500/40 transition-all">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase text-indigo-600 bg-indigo-500/10 px-3 py-1 rounded-xl">
                          3. Yearly Review
                        </span>
                        <span className="text-[10px] font-bold text-slate-400">Full Calendar Year</span>
                      </div>

                      <h4 className="font-heading font-black text-base text-slate-900 dark:text-white">
                        Combine Yearly Current Affairs
                      </h4>

                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Select Year (01 Jan → 31 Dec). Summarizes all available monthly compilations and reports any missing months.
                      </p>

                      <div className="space-y-3 pt-2">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase">Year</label>
                          <select
                            value={yearlyYear}
                            onChange={e => setYearlyYear(e.target.value)}
                            className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500 font-bold"
                          >
                            {['2026', '2025', '2024'].map(yr => (
                              <option key={yr} value={yr}>{yr}</option>
                            ))}
                          </select>
                        </div>

                        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 pt-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={yearlyCombineAvailableOnly}
                            onChange={e => setYearlyCombineAvailableOnly(e.target.checked)}
                            className="w-4 h-4 rounded text-amber-500 focus:ring-amber-500"
                          />
                          <span>Combine available months if incomplete</span>
                        </label>
                      </div>
                    </div>

                    <button
                      onClick={handlePreviewYearly}
                      className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl text-xs uppercase tracking-wider shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Preview Yearly Aggregation</span>
                    </button>
                  </div>

                </div>
              </div>
            ) : (
              <div className="space-y-6 animate-in fade-in duration-200">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">National, International & Bihar Special Articles</h3>
                    <p className="text-[10px] text-slate-500">Publish descriptive topic analyses, editorials, and GS syllabus-aligned articles.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        setCaForm({ id: '', title: '', category: 'National', publishDate: new Date().toLocaleDateString('en-CA'), summary: '', content: '', relevance: '', context: '', analysis: '', wayForward: '', practiceQuestion: '' });
                        setActiveModal({ type: 'add' });
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl text-xs shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add National Article</span>
                    </button>
                    <button
                      onClick={() => {
                        setCaForm({ id: '', title: '', category: 'International', publishDate: new Date().toLocaleDateString('en-CA'), summary: '', content: '', relevance: '', context: '', analysis: '', wayForward: '', practiceQuestion: '' });
                        setActiveModal({ type: 'add' });
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-2xl text-xs shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add International Article</span>
                    </button>
                    <button
                      onClick={() => {
                        setCaForm({ id: '', title: '', category: 'Bihar Special', publishDate: new Date().toLocaleDateString('en-CA'), summary: '', content: '', relevance: '', context: '', analysis: '', wayForward: '', practiceQuestion: '' });
                        setActiveModal({ type: 'add' });
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add Bihar Special Article</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {caList.map((article, idx) => (
                    <div key={article.id || idx} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl flex justify-between items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-amber-500/10 text-amber-600">{article.category}</span>
                          {article.title_hi || article.language === 'bilingual' ? (
                            <span className="px-2 py-0.5 rounded text-[9px] font-black bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                              🌐 Bilingual (Both)
                            </span>
                          ) : article.language === 'hi' ? (
                            <span className="px-2 py-0.5 rounded text-[9px] font-black bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/30">
                              Hindi Primary
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[9px] font-black bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                              EN (AI Hindi)
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400">{article.publishDate}</span>
                        </div>
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-1">{article.title}</h4>
                        <p className="text-xs text-slate-500 line-clamp-1">{article.summary}</p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => { setCaForm(article); setActiveModal({ type: 'edit', index: idx }); }} className="p-2 border border-slate-200 dark:border-white/10 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                        <button onClick={() => handleDeleteCA(article.id)} className="p-2 border border-red-200 dark:border-red-900/50 rounded-xl hover:bg-red-50 text-red-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Modal add/edit CA (Topic Articles) */}
            {activeModal && activeTab === 'Current Affairs' && (
              <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <form onSubmit={handleSaveCA} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.08] p-6 sm:p-8 rounded-3xl max-w-5xl w-full max-h-[90vh] flex flex-col space-y-4 shadow-2xl">
                  <div className="flex justify-between items-center border-b pb-3 shrink-0">
                    <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                      {activeModal.type === 'add' ? 'Add Current Affairs Article' : 'Edit Current Affairs Article'}
                    </h3>
                    <button
                      type="button" onClick={() => setActiveModal(null)}
                      className="text-slate-400 hover:text-slate-650 cursor-pointer font-bold text-sm"
                    >
                      ✕ Close
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5 sm:col-span-1">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Article Title</label>
                      <input
                        type="text" required value={caForm.title}
                        onChange={(e) => setCaForm({ ...caForm, title: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-2xl text-xs outline-none font-bold"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Category</label>
                      <select
                        value={caForm.category}
                        onChange={(e) => setCaForm({ ...caForm, category: e.target.value as CurrentAffairArticle['category'] })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-2xl text-xs outline-none font-bold cursor-pointer"
                      >
                        <option value="National">National</option>
                        <option value="International">International</option>
                        <option value="Bihar Special">Bihar Special</option>
                        <option value="Arunachal Special">Arunachal Special</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-amber-500 font-bold uppercase">Primary Article Language</label>
                      <select
                        value={caForm.language || 'en'}
                        onChange={(e) => setCaForm({ ...caForm, language: e.target.value })}
                        className="w-full px-4 py-2 border border-amber-500/40 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-2xl text-xs outline-none font-bold cursor-pointer"
                      >
                        <option value="en">English</option>
                        <option value="hi">Hindi</option>
                        <option value="bilingual">Bilingual</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-5 pr-2">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Syllabus & Topic Mapping</label>
                      <input
                        type="text" value={caForm.relevance || ''}
                        onChange={(e) => setCaForm({ ...caForm, relevance: e.target.value })}
                        placeholder="e.g. Constitutional Amendments, Economic Policy..."
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Why in News? (Context)</label>
                      <textarea
                        rows={2} value={caForm.context || ''}
                        onChange={(e) => setCaForm({ ...caForm, context: e.target.value })}
                        placeholder="Explain the background trigger context..."
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Short Summary (Blurb)</label>
                      <textarea
                        rows={2} required value={caForm.summary}
                        onChange={(e) => setCaForm({ ...caForm, summary: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Article Content (Rich Editor)</label>
                      <RichTextEditor
                        value={caForm.content || ''}
                        onChange={(html) => setCaForm({ ...caForm, content: html })}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Way Forward (Recommendations)</label>
                      <textarea
                        rows={2} value={caForm.wayForward || ''}
                        onChange={(e) => setCaForm({ ...caForm, wayForward: e.target.value })}
                        placeholder="Provide closing policy recommendation details..."
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Practice Question</label>
                      <textarea
                        rows={2} value={caForm.practiceQuestion || ''}
                        onChange={(e) => setCaForm({ ...caForm, practiceQuestion: e.target.value })}
                        placeholder="Enter practice question based on this article..."
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-2xl">
                      Cancel
                    </button>
                    <button type="submit" className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-2xl">
                      Publish Article
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Modal add/edit Blog Post */}
            {activeModal && (activeTab as string) === 'Blogs' && (
              <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <form onSubmit={handleSaveBlog} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.08] p-6 sm:p-8 rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col space-y-4 shadow-2xl">
                  <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/10 pb-3 shrink-0">
                    <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                      {activeModal.type === 'add' ? 'Create New Blog Post' : 'Edit Blog Post'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer font-bold text-sm"
                    >
                      ✕ Close
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-4 pr-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Article Title *</label>
                        <input
                          type="text"
                          required
                          value={blogForm.title}
                          onChange={(e) => setBlogForm({ ...blogForm, title: e.target.value })}
                          placeholder="e.g. 71st BPSC Prelims Strategy & Syllabus Breakdown..."
                          className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs outline-none font-bold"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Category</label>
                        <input
                          type="text"
                          value={blogForm.category}
                          onChange={(e) => setBlogForm({ ...blogForm, category: e.target.value })}
                          placeholder="Strategy, Current Affairs, Economy..."
                          className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Estimated Read Time</label>
                        <input
                          type="text"
                          value={blogForm.readTime}
                          onChange={(e) => setBlogForm({ ...blogForm, readTime: e.target.value })}
                          placeholder="5 min read"
                          className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-amber-500 font-bold uppercase">URL Slug (Auto-generated from title if blank)</label>
                        <input
                          type="text"
                          value={blogForm.slug || ''}
                          onChange={(e) => setBlogForm({ ...blogForm, slug: e.target.value })}
                          placeholder="e.g. 71st-bpsc-prelims-strategy"
                          className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-amber-500/40 rounded-2xl text-slate-900 dark:text-white text-xs outline-none font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Publisher / Author Name</label>
                        <input
                          type="text"
                          value={blogForm.author_name || blogForm.author || ''}
                          onChange={(e) => setBlogForm({ ...blogForm, author_name: e.target.value, author: e.target.value })}
                          placeholder="e.g. Final Attempt Team or Author Name"
                          className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Publisher Photo / Avatar URL</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={blogForm.author_image || blogForm.authorImage || ''}
                            onChange={(e) => setBlogForm({ ...blogForm, author_image: e.target.value, authorImage: e.target.value })}
                            placeholder="https://... or select photo"
                            className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs outline-none font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => setMediaPickerConfig({ isOpen: true, field: 'blogAuthorImage' })}
                            className="px-3 py-2.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-2xl text-xs font-bold shrink-0 cursor-pointer"
                          >
                            🖼️ Media
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Cover Image URL</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={blogForm.imageUrl || ''}
                          onChange={(e) => setBlogForm({ ...blogForm, imageUrl: e.target.value })}
                          placeholder="https://..."
                          className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs outline-none font-mono text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => setMediaPickerConfig({ isOpen: true, field: 'blogImage' })}
                          className="px-3 py-2.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-2xl text-xs font-bold shrink-0 cursor-pointer"
                        >
                          🖼️ Media
                        </button>
                      </div>
                    </div>

                    {/* Multi-Language & Publishing Target Settings */}
                    <div className="p-4 bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                          🌐 Destination & Medium Controls
                        </span>
                        <span className="text-[10px] text-slate-500">Route to English, Hindi, or Both pages</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">Publish Destination Page *</label>
                          <select
                            value={blogForm.publish_target || 'both'}
                            onChange={(e) => setBlogForm({ ...blogForm, publish_target: e.target.value as 'both' | 'english' | 'hindi' })}
                            className="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border-2 border-amber-500 rounded-2xl text-slate-900 dark:text-white text-xs font-black outline-none cursor-pointer shadow-xs"
                          >
                            <option value="both">Both Pages — /blog AND /blog-hindi</option>
                            <option value="hindi">Hindi Page Only — /blog-hindi</option>
                            <option value="english">English Page Only — /blog</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">Language Track</label>
                          <select
                            value={blogForm.language || 'en'}
                            onChange={(e) => setBlogForm({ ...blogForm, language: e.target.value })}
                            className="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs font-bold outline-none cursor-pointer"
                          >
                            <option value="en">English Primary</option>
                            <option value="hi">Hindi Primary (हिन्दी)</option>
                            <option value="bilingual">Bilingual (Dedicated EN & HI Content)</option>
                          </select>
                        </div>
                      </div>

                      {/* Prominent Visual Destination Badge */}
                      <div className="p-3 bg-white dark:bg-slate-850 rounded-xl border border-amber-500/30 flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-600 dark:text-slate-300">Live Destination Preview:</span>
                        {(blogForm.publish_target === 'hindi') ? (
                          <span className="px-3 py-1 rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400 font-black flex items-center gap-1.5 border border-orange-500/30">
                            <span>Appears ONLY on:</span>
                            <code className="font-mono underline">/blog-hindi</code>
                          </span>
                        ) : (blogForm.publish_target === 'english') ? (
                          <span className="px-3 py-1 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 font-black flex items-center gap-1.5 border border-blue-500/30">
                            <span>Appears ONLY on:</span>
                            <code className="font-mono underline">/blog</code>
                          </span>
                        ) : (
                          <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black flex items-center gap-1.5 border border-emerald-500/30">
                            <span>Appears on BOTH:</span>
                            <code className="font-mono">/blog</code> &amp; <code className="font-mono">/blog-hindi</code>
                          </span>
                        )}
                      </div>

                      {/* Hindi Dedicated Fields (Shown for Hindi or Both) */}
                      {(blogForm.publish_target === 'hindi' || blogForm.publish_target === 'both' || blogForm.language === 'bilingual' || blogForm.language === 'hi') && (
                        <div className="space-y-3 pt-2 border-t border-amber-500/20">
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase">
                              Hindi Title (हिन्दी शीर्षक)
                            </label>
                            <input
                              type="text"
                              value={blogForm.title_hi || ''}
                              onChange={(e) => setBlogForm({ ...blogForm, title_hi: e.target.value })}
                              placeholder="उदा. 71वीं BPSC प्रारम्भिक परीक्षा विशेष रणनीति..."
                              className="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-amber-500/30 rounded-2xl text-slate-900 dark:text-white text-xs outline-none font-bold"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase">
                              Hindi Short Summary (हिन्दी संक्षिप्त विवरण)
                            </label>
                            <textarea
                              rows={2}
                              value={blogForm.blurb_hi || ''}
                              onChange={(e) => setBlogForm({ ...blogForm, blurb_hi: e.target.value })}
                              placeholder="हिन्दी ब्लॉग कार्ड पर प्रदर्शित होने वाला संक्षिप्त विवरण..."
                              className="w-full px-4 py-2.5 bg-white dark:bg-slate-800 border border-amber-500/30 rounded-2xl text-slate-900 dark:text-white text-xs outline-none"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase">
                              Hindi Body Content (हिन्दी विस्तृत लेख)
                            </label>
                            <RichTextEditor
                              value={blogForm.content_hi || ''}
                              onChange={(html) => setBlogForm({ ...blogForm, content_hi: html })}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">English Short Summary (Blurb)</label>
                      <textarea
                        rows={2}
                        value={blogForm.blurb || ''}
                        onChange={(e) => setBlogForm({ ...blogForm, blurb: e.target.value })}
                        placeholder="Brief summary sentence that appears on blog cards..."
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">English Article Content (Rich Editor)</label>
                      <RichTextEditor
                        value={blogForm.content || ''}
                        onChange={(html) => setBlogForm({ ...blogForm, content: html })}
                      />
                    </div>

                    {/* Standalone HTML Paper / Interactive Quiz Upload (Optional) */}
                    <div className="p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/25 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                            Standalone HTML Paper / Interactive Quiz (Optional)
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Upload a self-contained <code className="font-mono">.html</code> question paper or paste HTML code. When present, <code className="font-mono">/blog/[slug]</code> renders it full-screen inside an interactive frame and auto-connects <code className="font-mono">LEADERBOARD_URL</code> to your Paper Results leaderboard.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer transition-colors shadow-sm">
                            <span>Upload .html File</span>
                            <input
                              type="file"
                              accept=".html,.htm,text/html"
                              className="hidden"
                              onChange={async (ev) => {
                                const file = ev.target.files?.[0];
                                if (!file) return;
                                const text = await file.text();
                                const titleMatch = text.match(/<h1[^>]*>([^<]+)<\/h1>/i) || text.match(/<title[^>]*>([^<]+)<\/title>/i);
                                const extractedTitle = titleMatch ? titleMatch[1].replace(/\s*\|.*$/, '').trim() : file.name.replace(/\.(html|htm)$/i, '');
                                setBlogForm((prev) => ({
                                  ...prev,
                                  customHtml: text,
                                  title: prev.title || extractedTitle,
                                  category: prev.category || 'Question Paper',
                                  content: prev.content || `<p>${extractedTitle}</p>`,
                                }));
                                ev.target.value = '';
                              }}
                            />
                          </label>
                          {blogForm.customHtml && (
                            <button
                              type="button"
                              onClick={() => setBlogForm({ ...blogForm, customHtml: '' })}
                              className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer transition-colors"
                            >
                              Clear HTML
                            </button>
                          )}
                        </div>
                      </div>

                      {blogForm.customHtml ? (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                            HTML attached ({(blogForm.customHtml.length / 1024).toFixed(1)} KB)
                          </div>
                          <textarea
                            rows={4}
                            value={blogForm.customHtml}
                            onChange={(e) => setBlogForm({ ...blogForm, customHtml: e.target.value })}
                            placeholder="<!DOCTYPE html>..."
                            className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-indigo-500/30 rounded-xl text-slate-900 dark:text-slate-100 text-[11px] font-mono outline-none"
                          />
                        </div>
                      ) : (
                        <textarea
                          rows={2}
                          value={blogForm.customHtml || ''}
                          onChange={(e) => setBlogForm({ ...blogForm, customHtml: e.target.value })}
                          placeholder="Or paste standalone <!DOCTYPE html> code here..."
                          className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-slate-100 text-[11px] font-mono outline-none"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-white/10 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="px-5 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold rounded-2xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black rounded-2xl cursor-pointer shadow-md"
                    >
                      Save & Publish Blog Post
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Edition Designer Modal */}
            {isEditionModalOpen && editingEdition && (
              <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.08] p-6 sm:p-8 rounded-3xl max-w-6xl w-full max-h-[90vh] flex flex-col space-y-6 shadow-2xl relative">
                  <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/10 pb-4 shrink-0">
                    <h3 className="font-heading font-black text-base text-slate-900 dark:text-white">
                      {editingEdition.id ? 'Edit Current Affairs Edition' : 'Create Current Affairs Edition'}
                    </h3>
                    <button
                      type="button" onClick={() => setIsEditionModalOpen(false)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer font-bold text-xs"
                    >
                      ✕ Close
                    </button>
                  </div>

                  <form onSubmit={handleSaveDynamicEdition} className="flex flex-col flex-1 min-h-0 space-y-4">
                    <div className="flex-1 overflow-y-auto space-y-5 pr-2">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">Publish Date <span className="text-red-500">*</span></label>
                          <input
                            type="date" required value={editingEdition.publishDate}
                            onChange={(e) => setEditingEdition({ ...editingEdition, publishDate: e.target.value })}
                            className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs font-bold focus:border-amber-500 outline-none"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">Publish Destination Page</label>
                          <select
                            value={editingEdition.publish_target || 'both'}
                            onChange={(e) => setEditingEdition({ ...editingEdition, publish_target: e.target.value as 'both' | 'english' | 'hindi' })}
                            className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-amber-500/40 rounded-2xl text-slate-900 dark:text-white text-xs font-bold focus:border-amber-500 outline-none cursor-pointer"
                          >
                            <option value="both">🌐 Both English & Hindi Hubs</option>
                            <option value="english">English Page Only (/current-affairs)</option>
                            <option value="hindi">Hindi Page Only (/current-affairs-hindi)</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">Edition Summary (English)</label>
                          <input
                            type="text" value={editingEdition.summary || ''}
                            onChange={(e) => setEditingEdition({ ...editingEdition, summary: e.target.value })}
                            placeholder="Daily highlights overview..."
                            className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs focus:border-amber-500 outline-none"
                          />
                        </div>
                      </div>

                      {/* Hindi Edition Summary Header if Hindi or Both */}
                      {(editingEdition.publish_target === 'hindi' || editingEdition.publish_target === 'both' || !editingEdition.publish_target) && (
                        <div className="p-3 bg-amber-500/5 border border-amber-500/20 rounded-2xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase">
                              Hindi Edition Headline (हिन्दी शीर्षक)
                            </label>
                            <input
                              type="text"
                              value={editingEdition.title_hi || ''}
                              onChange={(e) => setEditingEdition({ ...editingEdition, title_hi: e.target.value })}
                              placeholder="उदा. दैनिक समसामयिकी सार संग्रह..."
                              className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-amber-500/30 rounded-xl text-slate-900 dark:text-white text-xs font-bold outline-none"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase">
                              Hindi Edition Summary (हिन्दी संक्षिप्त सार)
                            </label>
                            <input
                              type="text"
                              value={editingEdition.summary_hi || ''}
                              onChange={(e) => setEditingEdition({ ...editingEdition, summary_hi: e.target.value })}
                              placeholder="उदा. आज के प्रमुख राष्ट्रीय एवं बिहार सामयिकी बिंदु..."
                              className="w-full px-3 py-1.5 bg-white dark:bg-slate-800 border border-amber-500/30 rounded-xl text-slate-900 dark:text-white text-xs outline-none"
                            />
                          </div>
                        </div>
                      )}

                      {/* ARTICLE LIST CONTAINER */}
                      <div className="space-y-4 border-t border-slate-100 dark:border-white/10 pt-4">
                        <div className="flex flex-wrap justify-between items-center gap-2">
                          <h4 className="text-xs font-black uppercase text-slate-600 dark:text-slate-350 tracking-wider">Edition Articles List ({(editingEdition.articles || []).length})</h4>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button" onClick={() => handleAddArticleToEdition('PLACES_IN_NEWS')}
                              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm"
                            >
                              <Plus className="w-4 h-4" />
                              <span>+ Add Places in News</span>
                            </button>
                            <button
                              type="button" onClick={() => handleAddArticleToEdition('EDITORIAL')}
                              className="px-4 py-2 bg-[#8B1A2B] hover:bg-[#701422] text-white text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm"
                            >
                              <Plus className="w-4 h-4" />
                              <span>+ Add Editorial</span>
                            </button>
                            <button
                              type="button" onClick={() => handleAddArticleToEdition('NATIONAL')}
                              className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm"
                            >
                              <Plus className="w-4 h-4" />
                              <span>+ Add Article to Edition</span>
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          {(!editingEdition.articles || editingEdition.articles.length === 0) ? (
                            <div className="p-8 text-center bg-slate-50 dark:bg-slate-950/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                              <p className="text-xs text-slate-500 font-medium">No articles added to this edition yet. Click &quot;+ Add Article to Edition&quot; above.</p>
                            </div>
                          ) : (
                            editingEdition.articles.map((art) => (
                              <div key={art.id} className="flex justify-between items-center p-4 bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-white/[0.04] rounded-2xl">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 border border-amber-500/20">{art.category}</span>
                                    <span className="text-[10px] text-slate-400">{art.importance} Importance &bull; {art.readingTime}</span>
                                    {art.publish_target === 'hindi' ? (
                                      <span className="px-2 py-0.5 rounded text-[9px] font-black bg-orange-500/15 text-orange-600 border border-orange-500/30">Hindi Portal Only</span>
                                    ) : art.publish_target === 'english' ? (
                                      <span className="px-2 py-0.5 rounded text-[9px] font-black bg-blue-500/15 text-blue-600 border border-blue-500/30">English Portal Only</span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded text-[9px] font-black bg-emerald-500/15 text-emerald-600 border border-emerald-500/30">Both Portals</span>
                                    )}
                                  </div>
                                  <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">{art.title}</h5>
                                  {art.title_hi && <p className="text-[10px] text-amber-600 font-semibold">{art.title_hi}</p>}
                                </div>
                                <div className="flex gap-2 items-center">
                                  {editingEdition.id && art.id && (
                                    <label className="flex items-center gap-1 text-[9px] font-bold uppercase text-slate-400" title="Move this article to another date's edition">
                                      Move
                                      <input
                                        type="date"
                                        value={editingEdition.publishDate}
                                        max={new Date().toLocaleDateString('en-CA')}
                                        onChange={(e) => handleMoveArticleToDate(art, e.target.value)}
                                        className="px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-white text-[11px] font-bold outline-none focus:border-amber-500"
                                      />
                                    </label>
                                  )}
                                  {art.slug && (
                                    <a
                                      href={art.publish_target === 'hindi' ? '/current-affairs-hindi' : `/current-affairs/daily/${editingEdition.publishDate}/${(art.category || 'national').toLowerCase()}/${art.slug}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-2 border border-blue-200 dark:border-blue-800 rounded-xl hover:bg-blue-50 text-blue-600 dark:text-blue-400 cursor-pointer flex items-center justify-center"
                                      title={art.publish_target === 'hindi' ? 'View in Hindi Portal (/current-affairs-hindi)' : 'View in Daily Reader'}
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                  <button
                                    type="button" onClick={() => {
                                      setEditingArticle(art);
                                      setIsArticleModalOpen(true);
                                    }}
                                    className="p-2 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button" onClick={() => handleDeleteArticleFromEdition(art.id)}
                                    className="p-2 border border-red-200 dark:border-red-900/50 rounded-xl hover:bg-red-50 text-red-500 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Modal Footer Actions - Fixed at Bottom */}
                    <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-white/10 shrink-0">
                      <button
                        type="button" onClick={() => setIsEditionModalOpen(false)}
                        className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-2xl cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold rounded-2xl shadow-md cursor-pointer flex items-center gap-1.5"
                      >
                        <span>Save &amp; Publish Edition</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* Claude AI Current Affairs Smart Importer Modal */}
            <ClaudeCurrentAffairsModal
              isOpen={isClaudeImportOpen}
              onClose={() => setIsClaudeImportOpen(false)}
              onSuccess={async () => {
                const list = await db.getDynamicCurrentAffairsEditions(true);
                setDynamicEditionsList(list);
              }}
            />

            {/* Dynamic Article Creator Sub-Modal */}
            {isArticleModalOpen && editingArticle && (
              <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.08] p-6 sm:p-8 rounded-3xl max-w-5xl w-full max-h-[90vh] flex flex-col space-y-6 shadow-2xl relative">
                  <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/10 pb-4 shrink-0">
                    <h3 className="font-heading font-black text-base text-slate-900 dark:text-white">
                      Add / Edit Article ({activeArticleCategory})
                    </h3>
                    <input
                      type="text"
                      value={coverIdea}
                      onChange={(e) => setCoverIdea(e.target.value)}
                      placeholder="Cover background idea (optional), e.g. cargo ships at a port"
                      className="ml-auto mr-2 w-72 px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-white text-xs outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={handleGenerateArticleCover}
                      disabled={isGeneratingCover}
                      title="Design a 16:9 cover with the Final Attempt logo, the title and a matching background, and put it at the top of the article"
                      className="mr-4 flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                    >
                      {isGeneratingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      <span>{isGeneratingCover ? 'Designing cover…' : 'Generate Cover (16:9)'}</span>
                    </button>
                    <button
                      type="button" onClick={() => setIsArticleModalOpen(false)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer font-bold text-xs"
                    >
                      ✕ Close
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-5 pr-2">
                    {/* Basic Meta */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Article Title (शीर्षक) <span className="text-amber-500">*</span></label>
                        <input
                          type="text" value={editingArticle.title || ''}
                          onChange={(e) => setEditingArticle({ ...editingArticle, title: e.target.value })}
                          placeholder="Enter article title in English or Hindi..."
                          className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs font-bold focus:border-amber-500 outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">URL Slug (leave empty to auto-generate)</label>
                        <input
                          type="text" value={editingArticle.slug || ''}
                          onChange={(e) => setEditingArticle({ ...editingArticle, slug: e.target.value })}
                          className="w-full px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs font-mono focus:border-amber-500 outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Category</label>
                        <select
                          value={editingArticle.category || 'NATIONAL'}
                          onChange={(e) => setEditingArticle({ ...editingArticle, category: e.target.value as 'NATIONAL' | 'INTERNATIONAL' | 'BIHAR' | 'ARUNACHAL' | 'UP' })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        >
                          <option value="NATIONAL">NATIONAL</option>
                          <option value="INTERNATIONAL">INTERNATIONAL</option>
                          <option value="BIHAR">BIHAR</option>
                          <option value="ARUNACHAL">ARUNACHAL</option>
                          <option value="UP">UP (UTTAR PRADESH)</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Importance</label>
                        <select
                          value={editingArticle.importance}
                          onChange={(e) => setEditingArticle({ ...editingArticle, importance: e.target.value as 'HIGH' | 'MEDIUM' | 'LOW' })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        >
                          <option>HIGH</option>
                          <option>MEDIUM</option>
                          <option>LOW</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Reading Time</label>
                        <input
                          type="text" value={editingArticle.readingTime}
                          onChange={(e) => setEditingArticle({ ...editingArticle, readingTime: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Publish Status</label>
                        <select
                          value={editingArticle.publishStatus}
                          onChange={(e) => setEditingArticle({ ...editingArticle, publishStatus: e.target.value as 'DRAFT' | 'PUBLISHED' })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        >
                          <option>PUBLISHED</option>
                          <option>DRAFT</option>
                        </select>
                      </div>
                    </div>

                      {/* Multi-Language & Publishing Target Settings */}
                      <div className="p-4 bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-4">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                            🌐 Article Destination & Language
                          </span>
                          <span className="text-[10px] text-slate-500">Choose where this article should appear</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-slate-400 font-bold uppercase">Publish Destination</label>
                            <select
                              value={editingArticle.publish_target || 'both'}
                              onChange={(e) => {
                                const target = e.target.value as 'both' | 'english' | 'hindi';
                                setEditingArticle({
                                  ...editingArticle,
                                  publish_target: target,
                                  language: target === 'hindi' ? 'hi' : target === 'english' ? 'en' : editingArticle.language || 'en'
                                });
                              }}
                              className="w-full px-4 py-2 bg-white dark:bg-slate-800 border border-amber-500/40 rounded-2xl text-slate-900 dark:text-white text-xs font-bold outline-none cursor-pointer"
                            >
                              <option value="english">English Page Only (/current-affairs)</option>
                              <option value="hindi">Hindi Page Only (/current-affairs-hindi)</option>
                              <option value="both">🌐 Both English & Hindi Hubs</option>
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-slate-400 font-bold uppercase">Language Track</label>
                            <select
                              value={editingArticle.language || (editingArticle.publish_target === 'hindi' ? 'hi' : 'en')}
                              onChange={(e) => setEditingArticle({ ...editingArticle, language: e.target.value as 'en' | 'hi' | 'bilingual' })}
                              className="w-full px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white text-xs font-bold outline-none cursor-pointer"
                            >
                              <option value="en">English Content</option>
                              <option value="hi">Hindi Content (हिन्दी)</option>
                              <option value="bilingual">Bilingual (Both EN & HI Provided)</option>
                            </select>
                          </div>
                        </div>

                        {/* Dedicated Hindi Fields (Shown for Hindi-only or Both) */}
                        {(editingArticle.publish_target === 'hindi' || editingArticle.publish_target === 'both' || editingArticle.language === 'bilingual' || editingArticle.language === 'hi') && (
                          <div className="space-y-3 pt-3 border-t border-amber-500/20">
                            <div className="space-y-1.5">
                              <label className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase">
                                Hindi Headline (हिन्दी शीर्षक - वैकल्पिक यदि ऊपर भरा गया है)
                              </label>
                              <input
                                type="text"
                                value={editingArticle.title_hi || ''}
                                onChange={(e) => setEditingArticle({ ...editingArticle, title_hi: e.target.value })}
                                placeholder="उदा. सर्वोच्च न्यायालय द्वारा अनुच्छेद 200 पर निर्देश..."
                                className="w-full px-4 py-2 bg-white dark:bg-slate-800 border border-amber-500/30 rounded-2xl text-slate-900 dark:text-white text-xs font-bold outline-none"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase">
                                Hindi Summary / Key Points (हिन्दी संक्षिप्त सार)
                              </label>
                              <textarea
                                rows={2}
                                value={editingArticle.summary_hi || ''}
                                onChange={(e) => setEditingArticle({ ...editingArticle, summary_hi: e.target.value })}
                                placeholder="उदा. राज्यपालों द्वारा विधेयकों पर निर्णय लेने हेतु संवैधानिक सीमाएं..."
                                className="w-full px-4 py-2 bg-white dark:bg-slate-800 border border-amber-500/30 rounded-2xl text-slate-900 dark:text-white text-xs outline-none"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[10px] text-amber-600 dark:text-amber-400 font-black uppercase">
                                Hindi Full Article Content (हिन्दी विस्तृत लेख)
                              </label>
                              <RichTextEditor
                                value={editingArticle.content_hi || ''}
                                onChange={(html) => setEditingArticle({ ...editingArticle, content_hi: html })}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* English / Primary Fields (Shown for English-only or Both) */}
                      {(editingArticle.publish_target !== 'hindi') && (
                        <div className="space-y-4 pt-2">
                          {/* Executive Summary */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-slate-400 font-bold uppercase">Executive Summary (Short Blurb)</label>
                            <textarea
                              rows={2} value={editingArticle.summary || ''}
                              onChange={(e) => setEditingArticle({ ...editingArticle, summary: e.target.value })}
                              placeholder="Brief overview blurb for cards and readers..."
                              className="w-full px-4 py-2 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 text-xs focus:border-amber-500 outline-none"
                            />
                          </div>

                          {/* EDITORIAL CONTENT FIELD */}
                          <div className="border-t pt-4 space-y-4">
                            <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">English Article Content</h4>

                            <div className="space-y-1.5">
                              <RichTextEditor
                                value={editingArticle.content || ''}
                                onChange={(html) => setEditingArticle({ ...editingArticle, content: html })}
                              />
                            </div>
                          </div>
                        </div>
                      )}

                    {/* METADATA FILTERS INPUTS */}
                    <div className="border-t pt-4 space-y-4">
                      <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Metadata Parameters</h4>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">Subjects (comma separated)</label>
                          <input
                            type="text"
                            value={Array.isArray(editingArticle.subjects) ? editingArticle.subjects.join(', ') : (editingArticle.subjects || '')}
                            onChange={(e) => setEditingArticle({ ...editingArticle, subjects: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
                            placeholder="Polity, Economy..."
                            className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">Exams (comma separated)</label>
                          <input
                            type="text"
                            value={Array.isArray(editingArticle.exams) ? editingArticle.exams.join(', ') : (editingArticle.exams || '')}
                            onChange={(e) => setEditingArticle({ ...editingArticle, exams: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
                            placeholder="BPSC, Foundation..."
                            className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <label className="text-[10px] text-slate-400 font-bold uppercase">Tags (comma separated)</label>
                            <button
                              type="button"
                              onClick={() => {
                                const title = editingArticle.title || editingArticle.title_hi || '';
                                const body = `${editingArticle.summary || ''} ${editingArticle.content || ''} ${editingArticle.content_hi || ''} ${editingArticle.whyInNews || ''}`;
                                const extracted = extractContentKeywords(title, body, {
                                  category: editingArticle.category,
                                  maxTags: 6
                                });
                                const current = Array.isArray(editingArticle.tags) ? editingArticle.tags : [];
                                const combined = Array.from(new Set([...current, ...extracted]));
                                setEditingArticle({ ...editingArticle, tags: combined });
                              }}
                              className="text-[10px] text-amber-500 hover:text-amber-600 font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Suggest from Content</span>
                            </button>
                          </div>
                          <input
                            type="text"
                            value={Array.isArray(editingArticle.tags) ? editingArticle.tags.join(', ') : (editingArticle.tags || '')}
                            onChange={(e) => setEditingArticle({ ...editingArticle, tags: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
                            placeholder="governance, budget, constitutional-amendment..."
                            className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                          />
                          {/* Suggested keywords preview pills */}
                          {(() => {
                            const title = editingArticle.title || editingArticle.title_hi || '';
                            const body = `${editingArticle.summary || ''} ${editingArticle.content || ''}`;
                            if (!title && !body) return null;
                            const suggestions = extractContentKeywords(title, body, {
                              category: editingArticle.category,
                              maxTags: 5
                            });
                            const current = new Set(Array.isArray(editingArticle.tags) ? editingArticle.tags : []);
                            const unselected = suggestions.filter(s => !current.has(s));
                            if (unselected.length === 0) return null;
                            return (
                              <div className="pt-1 flex flex-wrap items-center gap-1.5">
                                <span className="text-[9px] text-slate-400 font-semibold">Suggested:</span>
                                {unselected.map(s => (
                                  <button
                                    key={s}
                                    type="button"
                                    onClick={() => {
                                      const now = Array.isArray(editingArticle.tags) ? [...editingArticle.tags] : [];
                                      setEditingArticle({ ...editingArticle, tags: [...now, s] });
                                    }}
                                    className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 text-[10px] font-bold rounded-lg border border-amber-200/60 dark:border-amber-800/40 cursor-pointer transition-all"
                                  >
                                    + {s}
                                  </button>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    </div>

                    {/* SEO FIELDS */}
                    <div className="border-t pt-4 space-y-4">
                      <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">SEO Parameters</h4>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">SEO Title</label>
                          <input
                            type="text" value={editingArticle.seo?.seoTitle || ''}
                            onChange={(e) => setEditingArticle({ ...editingArticle, seo: { ...editingArticle.seo, seoTitle: e.target.value } })}
                            className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">Canonical URL</label>
                          <input
                            type="text" value={editingArticle.seo?.canonicalUrl || ''}
                            onChange={(e) => setEditingArticle({ ...editingArticle, seo: { ...editingArticle.seo, canonicalUrl: e.target.value } })}
                            className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">SEO Keywords</label>
                          <input
                            type="text" value={editingArticle.seo?.seoKeywords || ''}
                            onChange={(e) => setEditingArticle({ ...editingArticle, seo: { ...editingArticle.seo, seoKeywords: e.target.value } })}
                            className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-slate-400 font-bold uppercase">SEO Description</label>
                          <input
                            type="text" value={editingArticle.seo?.seoDescription || ''}
                            onChange={(e) => setEditingArticle({ ...editingArticle, seo: { ...editingArticle.seo, seoDescription: e.target.value } })}
                            className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Modal Footer Actions - Fixed at Bottom */}
                  <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-white/10 shrink-0">
                    <button
                      type="button" onClick={() => setIsArticleModalOpen(false)}
                      className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-2xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button" onClick={handleSaveArticleToEdition}
                      className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs rounded-2xl shadow-md cursor-pointer flex items-center gap-1.5"
                    >
                      <span>✓ Save Article</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
            {/* AGGREGATION PREVIEW MODAL */}
            {isPreviewModalOpen && aggregationPreview && (
              <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl p-6 sm:p-8 max-w-xl w-full space-y-6 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-4">
                    <div>
                      <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest bg-amber-500/10 px-2.5 py-0.5 rounded-lg border border-amber-500/20">
                        {aggregationPreview.type} AGGREGATION PREVIEW
                      </span>
                      <h3 className="text-xl font-heading font-black text-slate-900 dark:text-white mt-1">
                        {aggregationPreview.type === 'WEEKLY' && `Weekly Compilation (${aggregationPreview.fromDate} – ${aggregationPreview.toDate})`}
                        {aggregationPreview.type === 'MONTHLY' && `Monthly Compilation: ${aggregationPreview.monthName} ${aggregationPreview.year}`}
                        {aggregationPreview.type === 'YEARLY' && `Yearly Review: ${aggregationPreview.year}`}
                      </h3>
                    </div>

                    <button onClick={() => setIsPreviewModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer">
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Idempotency Status Badge */}
                  <div className={`p-4 rounded-2xl border flex items-center justify-between text-xs font-bold ${
                    aggregationPreview.isUpdate
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  }`}>
                    <div className="flex items-center gap-2">
                      {aggregationPreview.isUpdate ? (
                        <span>🔄 <strong>UPDATE / REBUILD:</strong> An existing compilation for this period was found and will be updated.</span>
                      ) : (
                        <span>✨ <strong>NEW CREATION:</strong> A new compilation record will be created for this period.</span>
                      )}
                    </div>
                  </div>

                  {/* Content Stats Overview */}
                  <div className="space-y-4 text-xs">
                    <div className="p-4 bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-white/10 rounded-2xl flex items-center justify-between">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Eligible Daily Articles Found:</span>
                      <span className="text-lg font-black text-amber-500">{aggregationPreview.articleCount || 0} Articles</span>
                    </div>

                    {/* Category Breakdown */}
                    <div className="space-y-2">
                      <span className="font-bold text-slate-400 uppercase text-[10px] tracking-wider">Category Breakdown:</span>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(aggregationPreview.categoryStats || {}).map(([cat, cnt]) => (
                          <span key={cat} className="px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-extrabold text-slate-900 dark:text-white border border-slate-200 dark:border-white/10">
                            {cat}: <span className="text-amber-500">{cnt as number}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Yearly Specific Month Availability Report */}
                    {aggregationPreview.type === 'YEARLY' && (
                      <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-white/10">
                        <div className="flex items-center justify-between font-bold text-xs">
                          <span className="text-slate-600 dark:text-slate-300">Month Availability:</span>
                          <span className="text-amber-500 font-extrabold">{aggregationPreview.availableCount} / 12 Months Available</span>
                        </div>

                        {Boolean(aggregationPreview.missingCount && aggregationPreview.missingCount > 0) && (
                          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-600 dark:text-red-400 text-xs font-semibold space-y-1">
                            <span className="font-extrabold block">⚠️ Missing Months ({aggregationPreview.missingCount}):</span>
                            <span>{aggregationPreview.missingMonths?.join(', ')}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Modal Actions */}
                  <div className="flex gap-3 pt-4 border-t border-slate-100 dark:border-white/10">
                    <button
                      onClick={() => setIsPreviewModalOpen(false)}
                      className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-2xl text-xs cursor-pointer"
                    >
                      Cancel
                    </button>

                    <button
                      onClick={() => {
                        if (aggregationPreview.type === 'WEEKLY') handleExecuteWeekly();
                        else if (aggregationPreview.type === 'MONTHLY') handleExecuteMonthly();
                        else if (aggregationPreview.type === 'YEARLY') handleExecuteYearly();
                      }}
                      disabled={aggregationExecuting}
                      className="flex-1 py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-2xl text-xs uppercase tracking-wider shadow-md cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {aggregationExecuting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <><Sparkles className="w-4 h-4" /><span>Combine & Save Compilation</span></>}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 7: BLOGS */}
        {activeTab === 'Blogs' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h3 className="font-extrabold text-sm text-slate-900">Blog Strategy Posts</h3>
              <button
                onClick={() => {
                  setBlogForm({ id: '', title: '', publishDate: '', readTime: '5 min read', category: 'Strategy', content: '', seoTitle: '', seoKeywords: '', seoDescription: '', blurb: '', title_hi: '', blurb_hi: '', content_hi: '', publish_target: 'both', language: 'en' });
                  setBlogLangTab('en');
                  setActiveModal({ type: 'add' });
                }}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-855 text-white font-bold rounded-2xl text-xs shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Add Post</span>
              </button>
            </div>

            <div className="space-y-4">
              {blogsList.map((post, idx) => (
                <div key={post.id} className="p-5 bg-white border border-slate-200 flex justify-between items-start rounded-3xl shadow-sm">
                  <div className="space-y-2">
                    <div className="flex gap-2 items-center text-[10px] font-bold text-slate-500">
                      <span className="text-blue-600">{post.category}</span>
                      <span>&bull;</span>
                      <span>{post.readTime}</span>
                    </div>
                    <h4 className="font-bold text-sm text-slate-900">{post.title}</h4>
                  </div>

                  <div className="flex gap-2 shrink-0 ml-4">
                    <button
                      onClick={() => {
                        setBlogForm(post);
                        setBlogLangTab((post.publish_target || post.publishTarget) === 'hindi' ? 'hi' : 'en');
                        setActiveModal({ type: 'edit', index: idx });
                      }}
                      className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-655"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteBlog(post.id)}
                      className="p-2 border border-red-100 rounded-xl hover:bg-red-650 hover:text-white text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Modal add/edit Blog */}
            {activeModal && activeTab === 'Blogs' && (
              <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <form onSubmit={handleSaveBlog} className="bg-white border border-slate-200 p-6 sm:p-8 rounded-3xl w-full md:w-[85vw] max-w-[85vw] space-y-6 shadow-2xl">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h3 className="font-extrabold text-base text-slate-900">
                      {activeModal.type === 'add' ? 'Create Blog Post' : 'Edit Blog Post'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveModal(null)}
                      className="text-slate-400 hover:text-slate-700 font-bold text-sm cursor-pointer"
                    >
                      ✕ Close
                    </button>
                  </div>

                  <div className="max-h-[75vh] overflow-y-auto space-y-6 pr-2">
                    {/* Language & destination — same flow as current affairs */}
                    <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-50/60 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] text-slate-500 font-bold uppercase">Show On</label>
                          <select
                            value={blogForm.publish_target || 'both'}
                            onChange={(e) => {
                              const t = e.target.value as 'both' | 'english' | 'hindi';
                              setBlogForm({ ...blogForm, publish_target: t });
                              if (t === 'hindi') setBlogLangTab('hi');
                              if (t === 'english') setBlogLangTab('en');
                            }}
                            className="px-3 py-2 border border-amber-500/40 rounded-xl text-slate-900 text-xs font-bold bg-white outline-none"
                          >
                            <option value="both">Both — /blog (English) &amp; /blog-hindi (हिंदी)</option>
                            <option value="english">English only — /blog</option>
                            <option value="hindi">Hindi only — /blog-hindi</option>
                          </select>
                        </div>
                        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                          {(['en', 'hi'] as const)
                            .filter((l) => (blogForm.publish_target || 'both') === 'both' || (l === 'hi') === (blogForm.publish_target === 'hindi'))
                            .map((l) => {
                              const filled = l === 'en'
                                ? Boolean((blogForm.title || '').trim() && (blogForm.content || '').replace(/<[^>]*>/g, '').trim())
                                : Boolean((blogForm.title_hi || '').trim() && (blogForm.content_hi || '').replace(/<[^>]*>/g, '').trim());
                              return (
                                <button
                                  key={l}
                                  type="button"
                                  onClick={() => setBlogLangTab(l)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${blogLangTab === l ? 'bg-[#F28C00] text-[#111]' : 'text-slate-600 hover:text-amber-600'}`}
                                >
                                  {l === 'en' ? 'English' : 'हिंदी'}
                                  <span className={`w-1.5 h-1.5 rounded-full ${filled ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                                </button>
                              );
                            })}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {(blogForm.publish_target || 'both') === 'both'
                          ? 'Dono tab bhariye: English version /blog par, Hindi version /blog-hindi par dikhega, aur article page par English ⇄ हिंदी switch aayega.'
                          : blogForm.publish_target === 'hindi'
                            ? 'Sirf Hindi version bhariye — ye sirf /blog-hindi par dikhega.'
                            : 'Sirf English version bhariye — ye sirf /blog par dikhega.'}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">{blogLangTab === 'hi' ? 'Hindi Title (हिंदी शीर्षक)' : 'English Title'}</label>
                        <input
                          type="text"
                          required={blogLangTab === 'hi' ? blogForm.publish_target === 'hindi' : blogForm.publish_target !== 'hindi'}
                          value={blogLangTab === 'hi' ? (blogForm.title_hi || '') : (blogForm.title || '')}
                          onChange={(e) => setBlogForm(blogLangTab === 'hi' ? { ...blogForm, title_hi: e.target.value } : { ...blogForm, title: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Category</label>
                        <input
                          type="text" required value={blogForm.category}
                          onChange={(e) => setBlogForm({ ...blogForm, category: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Read Time</label>
                        <input
                          type="text" required value={blogForm.readTime}
                          onChange={(e) => setBlogForm({ ...blogForm, readTime: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">SEO Target Title</label>
                        <input
                          type="text" value={blogForm.seoTitle || ''}
                          onChange={(e) => setBlogForm({ ...blogForm, seoTitle: e.target.value })}
                          placeholder="Meta title for Google results..."
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Tags (comma separated)</label>
                        <button
                          type="button"
                          onClick={() => {
                            const title = blogForm.title || blogForm.title_hi || '';
                            const body = `${blogForm.blurb || ''} ${blogForm.blurb_hi || ''} ${blogForm.content || ''} ${blogForm.content_hi || ''}`;
                            const extracted = extractContentKeywords(title, body, {
                              category: blogForm.category,
                              maxTags: 6
                            });
                            const current = Array.isArray(blogForm.tags)
                              ? blogForm.tags
                              : (typeof blogForm.tags === 'string' && blogForm.tags ? (blogForm.tags as string).split(',').map((s: string) => s.trim()).filter(Boolean) : []);
                            const combined = Array.from(new Set([...current, ...extracted]));
                            setBlogForm({ ...blogForm, tags: combined });
                          }}
                          className="text-[10px] text-amber-500 hover:text-amber-600 font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Suggest from Content</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        value={Array.isArray(blogForm.tags) ? blogForm.tags.join(', ') : (blogForm.tags || '')}
                        onChange={(e) => setBlogForm({ ...blogForm, tags: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })}
                        placeholder="strategy, bpsc-mains, interview-guidance..."
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                      {/* Suggested keywords preview pills */}
                      {(() => {
                        const title = blogForm.title || blogForm.title_hi || '';
                        const body = `${blogForm.blurb || ''} ${blogForm.blurb_hi || ''} ${blogForm.content || ''}`;
                        if (!title && !body) return null;
                        const suggestions = extractContentKeywords(title, body, {
                          category: blogForm.category,
                          maxTags: 5
                        });
                        const currentArr = Array.isArray(blogForm.tags)
                          ? blogForm.tags
                          : (typeof blogForm.tags === 'string' && blogForm.tags ? (blogForm.tags as string).split(',').map((s: string) => s.trim()).filter(Boolean) : []);
                        const current = new Set(currentArr);
                        const unselected = suggestions.filter(s => !current.has(s));
                        if (unselected.length === 0) return null;
                        return (
                          <div className="pt-1 flex flex-wrap items-center gap-1.5">
                            <span className="text-[9px] text-slate-400 font-semibold">Suggested:</span>
                            {unselected.map(s => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => {
                                  setBlogForm({ ...blogForm, tags: [...currentArr, s] });
                                }}
                                className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 text-[10px] font-bold rounded-lg border border-amber-200/60 dark:border-amber-800/40 cursor-pointer transition-all"
                              >
                                + {s}
                              </button>
                            ))}
                          </div>
                        );
                      })()}
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">SEO Keywords (Comma Separated)</label>
                      <input
                        type="text" value={blogForm.seoKeywords || ''}
                        onChange={(e) => setBlogForm({ ...blogForm, seoKeywords: e.target.value })}
                        placeholder="e.g. BPSC Polity notes, Article 356 Mains analysis"
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">SEO Meta Description</label>
                      <textarea
                        rows={2} value={blogForm.seoDescription || ''}
                        onChange={(e) => setBlogForm({ ...blogForm, seoDescription: e.target.value })}
                        placeholder="Search result snippet summary description..."
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">{blogLangTab === 'hi' ? 'Hindi Blurb (हिंदी सारांश)' : 'English Blurb (Short Intro Summary)'}</label>
                      <textarea
                        rows={2} value={blogLangTab === 'hi' ? (blogForm.blurb_hi || '') : (blogForm.blurb || '')}
                        onChange={(e) => setBlogForm(blogLangTab === 'hi' ? { ...blogForm, blurb_hi: e.target.value } : { ...blogForm, blurb: e.target.value })}
                        placeholder="Short introductory summary snippet..."
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Featured Cover Image</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={blogForm.imageUrl || ''}
                          onChange={(e) => setBlogForm({ ...blogForm, imageUrl: e.target.value })}
                          placeholder="Image URL or pick from Media DAM..."
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setMediaPickerConfig({ isOpen: true, field: 'blogImage' })}
                          className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-2xl shrink-0"
                        >
                          Pick
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">{blogLangTab === 'hi' ? 'Hindi Content (हिंदी लेख)' : 'English Content'}</label>
                      {blogLangTab === 'hi' ? (
                        <RichTextEditor
                          key="blog-content-hi"
                          value={blogForm.content_hi || ''}
                          onChange={(html) => setBlogForm(prev => ({ ...prev, content_hi: html }))}
                        />
                      ) : (
                        <RichTextEditor
                          key="blog-content-en"
                          value={blogForm.content || ''}
                          onChange={(html) => setBlogForm(prev => ({ ...prev, content: html }))}
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-2xl">
                      Cancel
                    </button>
                    <button type="submit" className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-2xl">
                      Publish Post
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* TAB 8: RESOURCES */}
        {(activeTab as string) === 'Resources' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h3 className="font-extrabold text-sm text-slate-900">Free Resources Downloads</h3>
              <button
                onClick={() => {
                  setResourceForm({ id: '', title: '', size: '2.5 MB', type: 'PDF', downloadCount: 0, url: '#', category: 'Prelims', subcategory: '' });
                  setActiveModal({ type: 'add' });
                }}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-2xl text-xs shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Add Resource</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {resourcesList.map((res, idx) => (
                <div key={res.id} className="p-5 bg-white border border-slate-200 flex justify-between items-center rounded-3xl shadow-sm">
                  <div className="space-y-1">
                    <h4 className="font-bold text-xs text-slate-900 leading-tight">{res.title}</h4>
                    <p className="text-[10px] text-slate-450 uppercase font-bold">Format: {res.type} &bull; Size: {res.size}</p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setResourceForm(res);
                        setActiveModal({ type: 'edit', index: idx });
                      }}
                      className="p-1.5 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-600"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteResource(res.id)}
                      className="p-1.5 border border-red-100 rounded-xl hover:bg-red-650 hover:text-white text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {/* Modal add/edit Resource */}
            {activeModal && (activeTab as string) === 'Resources' && (
              <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <form onSubmit={handleSaveResource} className="bg-white border border-slate-200 p-6 rounded-3xl max-w-lg w-full space-y-4 shadow-2xl">
                  <h3 className="font-extrabold text-sm text-slate-900">
                    {activeModal.type === 'add' ? 'Add Study Resource' : 'Edit Study Resource'}
                  </h3>

                  {/* ── File Upload ───────────────────────────────────── */}
                  <div className="space-y-2">
                    <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <svg className="w-3 h-3 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                      Upload File to Server
                    </label>

                    <label className={`relative flex flex-col items-center justify-center gap-2 px-4 py-5 border-2 border-dashed rounded-2xl cursor-pointer transition-all
                      ${resourceUploading ? 'border-blue-300 bg-blue-50' : 'border-slate-200 hover:border-blue-400 hover:bg-blue-50/50'}`}>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.txt,.mp4,.webm,.jpg,.jpeg,.png"
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        disabled={resourceUploading}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setResourceUploading(true);
                          try {
                            const fd = new FormData();
                            fd.append('file', file);
                            const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', body: fd });
                            const data = await res.json();
                            if (data.success && data.url) {
                              const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
                              const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
                              setResourceForm(prev => ({
                                ...prev,
                                url: data.url,
                                size: `${sizeMB} MB`,
                                type: ext,
                                title: prev.title || file.name.replace(/\.[^.]+$/, '')
                              }));
                            } else {
                              alert('Upload failed: ' + (data.error || 'Unknown error'));
                            }
                          } catch (err) {
                            console.error(err);
                            alert('Upload failed. Is the backend running?');
                          } finally {
                            setResourceUploading(false);
                          }
                        }}
                      />
                      {resourceUploading ? (
                        <>
                          <svg className="w-5 h-5 text-blue-500 animate-spin" fill="none" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" /><path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" className="opacity-75" /></svg>
                          <span className="text-xs text-blue-600 font-semibold">Uploading file to server…</span>
                        </>
                      ) : resourceForm.url && resourceForm.url.includes('/api/files/') ? (
                        <>
                          <svg className="w-5 h-5 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path d="M5 13l4 4L19 7" /></svg>
                          <span className="text-xs text-emerald-600 font-semibold">File uploaded! Click to replace.</span>
                          <a href={resourceForm.url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-blue-500 underline" onClick={e => e.stopPropagation()}>Preview file ↗</a>
                        </>
                      ) : (
                        <>
                          <svg className="w-6 h-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                          <span className="text-xs text-slate-500 font-semibold">Click or drag file here to upload</span>
                          <span className="text-[10px] text-slate-400">PDF, DOC, PPT, XLS, ZIP, MP4, images — max 500MB</span>
                        </>
                      )}
                    </label>

                    <p className="text-[9px] text-slate-400 font-medium">Files are stored on the backend server and served at <code className="font-mono">/api/files/filename</code></p>
                  </div>

                  <div className="border-t border-slate-100 pt-3 space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Resource Title</label>
                      <input
                        type="text" required value={resourceForm.title}
                        onChange={(e) => setResourceForm({ ...resourceForm, title: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        placeholder="e.g. BPSC Polity Notes 2025"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">File Size</label>
                        <input
                          type="text" value={resourceForm.size}
                          onChange={(e) => setResourceForm({ ...resourceForm, size: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                          placeholder="Auto-filled on upload"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Type</label>
                        <select
                          value={resourceForm.type}
                          onChange={(e) => setResourceForm({ ...resourceForm, type: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        >
                          <option>PDF</option>
                          <option>DOC</option>
                          <option>PPT</option>
                          <option>XLS</option>
                          <option>ZIP</option>
                          <option>MP4</option>
                          <option>Notes</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Category</label>
                        <select
                          value={resourceForm.category || 'Prelims'}
                          onChange={(e) => setResourceForm({ ...resourceForm, category: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        >
                          <option value="Prelims">Prelims</option>
                          <option value="Mains">Mains</option>
                          <option value="Infographics">Infographics</option>
                          <option value="Useful Documents">Useful Documents</option>
                          <option value="PYQ Solutions">PYQ Solutions</option>
                          <option value="Value Added Materials">Value Added Materials</option>
                          <option value="FA Publications">Final Attempt Publication</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-slate-400 font-bold uppercase">Subcategory</label>
                        <input
                          type="text"
                          value={resourceForm.subcategory || ''}
                          onChange={(e) => setResourceForm({ ...resourceForm, subcategory: e.target.value })}
                          placeholder="e.g. Economy, Modern History"
                          className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Download URL (auto-filled on upload)</label>
                      <input
                        type="text" value={resourceForm.url}
                        onChange={(e) => setResourceForm({ ...resourceForm, url: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 rounded-2xl text-slate-900 text-xs focus:border-slate-400 outline-none font-mono"
                        placeholder="Auto-filled after upload, or paste external URL"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-2xl">
                      Cancel
                    </button>
                    <button type="submit" className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-2xl">
                      Save Resource
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* TAB 9: COURSES */}
        {activeTab === 'Courses' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-white/70 backdrop-blur-md p-4 rounded-3xl border border-slate-200 shadow-xs">
              <div>
                <h3 className="font-extrabold text-sm text-slate-900">Manage Courses</h3>
                <p className="text-[10px] text-slate-500 font-medium">Configure programs, syllabus contents, and lecture materials.</p>
              </div>
              <div className="flex items-center gap-6">
                {/* Moodle style Edit Mode switch */}
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-655">Edit Mode</span>
                  <button
                    type="button"
                    onClick={() => setEditMode(!editMode)}
                    className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors duration-300 focus:outline-none ${editMode ? 'bg-slate-900' : 'bg-slate-300'
                      }`}
                  >
                    <div
                      className={`bg-white w-5 h-5 rounded-full shadow-md transform transition-transform duration-300 ${editMode ? 'translate-x-5' : 'translate-x-0'
                        }`}
                    />
                  </button>
                </div>
                {editMode && (
                  <button
                    onClick={() => {
                      setCourseForm({ id: `course-${Date.now()}`, slug: '', title: '', exam: 'BPSC', category: 'Prelims', description: '', fee: 4999, duration: '6 Months', schedule: 'Daily 2 hrs', isPublished: true, syllabusPdfUrl: '' });
                      setActiveModal({ type: 'add' });
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-2xl text-xs animate-in shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create Course</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {coursesList.map((course, idx) => (
                <div key={course.id} className="p-6 bg-white border border-slate-200 flex flex-col justify-between space-y-4 rounded-3xl shadow-sm hover:shadow-md transition-shadow">
                  <div>
                    <div className="flex justify-between items-start gap-4">
                      <Link href={`/courses/${course.slug || course.id}`} className="hover:underline">
                        <h4 className="font-bold text-sm text-slate-900 leading-tight">{course.title}</h4>
                        <p className="text-[10px] text-slate-400 font-mono mt-0.5">slug: <span className="text-slate-600 font-medium">/courses/{course.slug || course.id}</span></p>
                      </Link>
                      {editMode && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setCourseForm({ ...course, syllabusPdfUrl: course.syllabusPdfUrl || '' });
                              setActiveModal({ type: 'edit', index: idx });
                            }}
                            className="p-1.5 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-655"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              if (window.confirm('Delete this course?')) {
                                setCoursesList(prev => prev.filter(c => c.id !== course.id));
                                await fetch(`${BACKEND_URL}/api/lms/courses/${course.id}`, {
                                  method: 'DELETE',
                                  headers: { ...getAdminAuthHeaders() }
                                });
                              }
                            }}
                            className="p-1.5 border border-red-100 rounded-xl hover:bg-red-650 hover:text-white text-red-500 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 border border-amber-500/20">
                          {course.exam || 'BPSC'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 border border-blue-500/20">
                          {course.category}
                        </span>
                        <span className="text-[10px] text-slate-500 font-bold">
                          {typeof course.fee === 'number' ? `₹${course.fee.toLocaleString('en-IN')}` : (course.fee || '₹0')}
                        </span>
                        {course.syllabusPdfUrl ? (
                          <span className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                            <FileText className="w-2.5 h-2.5" /> Syllabus PDF
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-400">
                            No PDF
                          </span>
                        )}
                      </div>
                      <Link
                        href={`/admin/courses/${course.id}`}
                        className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-[10px] flex items-center gap-1 transition-all shadow-2xs"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open Editor</span>
                      </Link>
                    </div>
                    <p className="text-slate-650 text-xs leading-relaxed mt-2">{course.description}</p>
                  </div>

                  {/* Add sections and video lessons shortcut - Only render inside edit mode */}
                  {editMode && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Curriculum Builder</p>
                      <div className="flex flex-col gap-1.5">
                        <button
                          onClick={async () => {
                            const title = window.prompt('Enter Section/Chapter Title:');
                            if (title) {
                              await fetch(`${BACKEND_URL}/api/lms/courses/${course.id}/sections`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                                body: JSON.stringify({ title })
                              });
                              alert('Chapter created successfully!');
                            }
                          }}
                          className="w-full text-left px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 rounded-xl flex items-center gap-1.5 transition-colors"
                        >
                          <Plus className="w-3 h-3 text-slate-500" /> Add Chapter/Section
                        </button>

                        <button
                          onClick={async () => {
                            const title = window.prompt('Enter Lecture Video Title:');
                            const videoUrl = window.prompt('Enter Video/Lecture URL (e.g. YouTube / Media link):', '');
                            if (title && videoUrl) {
                              const secRes = await fetch(`${BACKEND_URL}/api/lms/courses/${course.id}/sections`, {
                                headers: { ...getAdminAuthHeaders() }
                              });
                              const secData = await secRes.json();
                              const sections = secData.data?.sections || secData.data || [];
                              if (sections.length === 0) {
                                alert('Please create a Chapter/Section first!');
                                return;
                              }
                              const targetSectionId = sections[0].id;
                              await fetch(`${BACKEND_URL}/api/lms/sections/${targetSectionId}/lessons`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                                body: JSON.stringify({ courseId: course.id, title, videoUrl, duration: '10 mins' })
                              });
                              alert('Lecture Video Added successfully!');
                            }
                          }}
                          className="w-full text-left px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 rounded-xl flex items-center gap-1.5 transition-colors"
                        >
                          <Plus className="w-3 h-3 text-slate-500" /> Add Lecture Video (to first section)
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-between items-center border-t border-slate-100 pt-3">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-extrabold text-amber-600">
                        {typeof course.fee === 'number' ? `₹${course.fee.toLocaleString('en-IN')}` : (course.fee || '₹0')}
                      </span>
                      {course.originalPrice ? (
                        <span className="text-xs text-slate-400 line-through font-semibold">
                          {typeof course.originalPrice === 'number' ? `₹${course.originalPrice.toLocaleString('en-IN')}` : course.originalPrice}
                        </span>
                      ) : null}
                      {course.discount ? (
                        <span className="text-[10px] font-extrabold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 uppercase">
                          {course.discount}
                        </span>
                      ) : null}
                    </div>

                    {/* iOS Designer Switch Toggle */}
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Published</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextPub = !course.isPublished;
                          setCoursesList(prev => prev.map(c => c.id === course.id ? { ...c, isPublished: nextPub } : c));
                          await fetch(`${BACKEND_URL}/api/lms/courses/${course.id}`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                            body: JSON.stringify({ isPublished: nextPub })
                          });
                        }}
                        className={`w-10 h-6 flex items-center rounded-full p-0.5 transition-all duration-300 focus:outline-none cursor-pointer ${course.isPublished ? 'bg-emerald-500' : 'bg-slate-350'
                          }`}
                        title="Click to toggle Live/Draft status of this Course"
                      >
                        <div
                          className={`bg-white w-5 h-5 rounded-full shadow-md transform transition-transform duration-300 ${course.isPublished ? 'translate-x-4' : 'translate-x-0'
                            }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {/* Modal add/edit Course */}
            {activeModal && activeTab === 'Courses' && (
              <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  const autoSlug = (courseForm.slug || courseForm.title.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/(^-|-$)/g, '') || courseForm.id).trim();
                  const payload = { ...courseForm, slug: autoSlug };
                  if (activeModal.type === 'add') {
                    const res = await fetch(`${BACKEND_URL}/api/lms/courses`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                      body: JSON.stringify(payload)
                    });
                    const resData = await res.json();
                    const createdCourse = resData?.data || payload;
                    setCoursesList(prev => [...prev, createdCourse]);
                  } else {
                    const id = courseForm.id;
                    setCoursesList(prev => prev.map(c => c.id === id ? payload : c));
                    await fetch(`${BACKEND_URL}/api/lms/courses/${id}`, {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                      body: JSON.stringify(payload)
                    });
                  }
                  setActiveModal(null);
                }} className="bg-white border border-slate-200 p-6 sm:p-8 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl">
                  <h3 className="font-extrabold text-sm text-slate-900">
                    {activeModal.type === 'add' ? 'Create Course' : 'Edit Course'}
                  </h3>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase">Course ID (Internal)</label>
                    <input
                      type="text" required value={courseForm.id}
                      disabled={activeModal.type === 'edit'}
                      onChange={(e) => setCourseForm({ ...courseForm, id: e.target.value })}
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400 disabled:opacity-50 font-mono text-[11px]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase">Course Slug (SEO URL)</label>
                    <input
                      type="text"
                      placeholder="e.g. bpsc-71st-prelims-foundation"
                      value={courseForm.slug || ''}
                      onChange={(e) => {
                        const clean = e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
                        setCourseForm({ ...courseForm, slug: clean });
                      }}
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400 font-mono text-[11px]"
                    />
                    <p className="text-[9px] text-slate-400">
                      Live URL: <span className="font-semibold text-slate-600">/courses/{courseForm.slug || courseForm.title?.toLowerCase()?.replace(/[^a-z0-9-]+/g, '-') || courseForm.id}</span>
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase">Course Title</label>
                    <input
                      type="text" required value={courseForm.title}
                      onChange={(e) => {
                        const newTitle = e.target.value;
                        const updates: Partial<Course> = { title: newTitle };
                        if (activeModal.type === 'add' && (!courseForm.slug || courseForm.slug === courseForm.title.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/(^-|-$)/g, ''))) {
                          updates.slug = newTitle.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/(^-|-$)/g, '');
                        }
                        setCourseForm({ ...courseForm, ...updates });
                      }}
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase">Description</label>
                    <textarea
                      required value={courseForm.description}
                      onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400 min-h-20"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Target Exam State</label>
                      <select
                        value={courseForm.exam || (availableExams[0]?.code || 'BPSC')}
                        onChange={(e) => setCourseForm({ ...courseForm, exam: e.target.value })}
                        className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400"
                      >
                        {availableExams.length > 0 ? (
                          availableExams.map((ex) => (
                            <option key={ex.id} value={ex.code || ex.name}>
                              {ex.code && ex.name && ex.code !== ex.name ? `${ex.code} (${ex.name})` : (ex.name || ex.code)}
                            </option>
                          ))
                        ) : (
                          <>
                            <option value="BPSC">BPSC (Bihar PCS)</option>
                            <option value="Arunachal PCS">Arunachal PCS (APPSC)</option>
                            <option value="UPPSC">UPPSC (UP PCS)</option>
                          </>
                        )}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Exam Stage / Category</label>
                      <select
                        value={courseForm.category || 'Prelims'}
                        onChange={(e) => setCourseForm({ ...courseForm, category: e.target.value })}
                        className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400"
                      >
                        <option value="Prelims">Prelims</option>
                        <option value="Mains">Mains</option>
                        <option value="Interview">Interview</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Discounted Fee (₹)</label>
                      <div className="relative flex items-center">
                        <span className="absolute left-2.5 text-slate-500 font-bold text-xs">₹</span>
                        <input
                          type="number" required value={courseForm.fee}
                          placeholder="4999"
                          onChange={(e) => setCourseForm({ ...courseForm, fee: Number(e.target.value) })}
                          className="w-full pl-6 pr-2 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400 font-semibold"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Original Price (₹)</label>
                      <div className="relative flex items-center">
                        <span className="absolute left-2.5 text-slate-500 font-bold text-xs">₹</span>
                        <input
                          type="number" value={courseForm.originalPrice || ''}
                          placeholder="9999"
                          onChange={(e) => setCourseForm({ ...courseForm, originalPrice: e.target.value ? Number(e.target.value) : '' })}
                          className="w-full pl-6 pr-2 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400 font-semibold text-slate-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Discount Tag</label>
                      <input
                        type="text" value={courseForm.discount || ''}
                        placeholder="50% OFF"
                        onChange={(e) => setCourseForm({ ...courseForm, discount: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400 font-bold text-emerald-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase">Duration</label>
                    <input
                      type="text" required value={courseForm.duration}
                      onChange={(e) => setCourseForm({ ...courseForm, duration: e.target.value })}
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400"
                    />
                  </div>

                  {/* Official Syllabus PDF Document Upload & URL */}
                  <div className="space-y-2 p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/40">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] text-blue-900 dark:text-blue-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-blue-600" />
                        <span>Official Course Syllabus Document (PDF)</span>
                      </label>
                      {courseForm.syllabusPdfUrl && (
                        <a
                          href={courseForm.syllabusPdfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-blue-600 hover:text-blue-800 font-bold underline flex items-center gap-1"
                        >
                          <span>View Uploaded PDF</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 leading-tight">
                      Upload or paste the direct URL to the official syllabus PDF. Students will see an interactive PDF viewer and download button in the course page.
                    </p>
                    <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Paste PDF link (https://.../syllabus.pdf) or click Upload"
                        value={courseForm.syllabusPdfUrl || ''}
                        onChange={(e) => setCourseForm({ ...courseForm, syllabusPdfUrl: e.target.value })}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-xs rounded-xl focus:outline-none focus:border-blue-500 font-mono"
                      />
                      <label className="w-full sm:w-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 transition-all shadow-sm">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{coursePdfUploading ? 'Uploading...' : 'Upload PDF'}</span>
                        <input
                          type="file"
                          accept="application/pdf"
                          className="hidden"
                          disabled={coursePdfUploading}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setCoursePdfUploading(true);
                            try {
                              const formData = new FormData();
                              formData.append('file', file);
                              formData.append('target', 'course_syllabus');
                              const res = await fetch(`${BACKEND_URL}/api/upload`, {
                                method: 'POST',
                                headers: getAdminAuthHeaders(),
                                body: formData
                              });
                              const data = await res.json();
                              if (data.success && data.url) {
                                setCourseForm(prev => ({ ...prev, syllabusPdfUrl: data.url }));
                                alert('✓ Course Syllabus PDF uploaded successfully! Remember to click "Save Course".');
                              } else {
                                alert(data.error || 'Failed to upload PDF.');
                              }
                            } catch (err: unknown) {
                              const msg = err instanceof Error ? err.message : String(err);
                              alert('Upload failed: ' + msg);
                            } finally {
                              setCoursePdfUploading(false);
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {/* Schedule, Format & Thumbnail */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Schedule / Timing</label>
                      <input
                        type="text"
                        placeholder="e.g. Daily 6:00 PM Live"
                        value={courseForm.schedule || ''}
                        onChange={(e) => setCourseForm({ ...courseForm, schedule: e.target.value })}
                        className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 font-bold uppercase">Course Format</label>
                      <select
                        value={courseForm.courseFormat || 'live'}
                        onChange={(e) => setCourseForm({ ...courseForm, courseFormat: e.target.value })}
                        className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400 font-semibold"
                      >
                        <option value="live">🔴 Live + Recorded</option>
                        <option value="recorded">📼 Self-Paced Recorded</option>
                        <option value="hybrid">🏫 Hybrid (Offline + Online)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 font-bold uppercase">Thumbnail Image URL (Optional)</label>
                    <input
                      type="text"
                      placeholder="https://.../course-thumbnail.webp"
                      value={courseForm.thumbnailUrl || ''}
                      onChange={(e) => setCourseForm({ ...courseForm, thumbnailUrl: e.target.value })}
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-2xl focus:outline-none focus:border-slate-400 font-mono"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={courseForm.isPublished !== false}
                      onChange={(e) => setCourseForm({ ...courseForm, isPublished: e.target.checked })}
                      className="rounded"
                    />
                    <span>Published (Visible on /courses page)</span>
                  </label>

                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-2xl">
                      Cancel
                    </button>
                    <button type="submit" className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-2xl">
                      Save Course
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* TAB: TEST SERIES */}
        {activeTab === 'Test Series' && (
          <TestSeriesAdmin BACKEND_URL={BACKEND_URL} />
        )}

        {/* TAB: DAILY QUIZ */}
        {activeTab === 'Daily Quiz' && (
          <DailyQuizCMS BACKEND_URL={BACKEND_URL} />
        )}

        {/* TAB: MAINS EVALUATION */}
        {activeTab === 'Mains Evaluation' && (
          <MainsEvaluationCMS accessToken={adminToken || undefined} />
        )}
      </main>

      {mediaPickerConfig.isOpen && (
        <MediaPicker
          allowedTypes={mediaPickerConfig.allowedTypes}
          onSelect={handleSelectMedia}
          onClose={() => setMediaPickerConfig({ isOpen: false, field: '' })}
        />
      )}

      {/* Promotional Overlay Modal Live Preview in Admin */}
      {previewPromoModal && (
        <PromoOverlayModal
          banner={settings.promoBanner}
          isPreview={true}
          onClosePreview={() => setPreviewPromoModal(false)}
        />
      )}

      {/* Super Admin User Profile & Role Assignment Popup Modal */}
      {selectedUserModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            
            {/* Modal Header */}
            <div className="p-6 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-500 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-lg">
                    User Management Console
                  </span>
                  {selectedUserModal.role === 'admin' && (
                    <span className="text-[10px] font-extrabold text-purple-600 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200">
                      👑 Admin Access
                    </span>
                  )}
                </div>
                <h3 className="font-heading font-black text-lg text-slate-900 dark:text-white">
                  {selectedUserModal.fullName}
                </h3>
              </div>

              <button
                onClick={() => setSelectedUserModal(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 sm:p-8 space-y-6 overflow-y-auto flex-grow">
              
              {/* Role Assignment Switcher */}
              <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                    👑 Assign Account Role (Super Admin Permission)
                  </label>
                  <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold">Real-Time Permission Sync</span>
                </div>
                
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { role: 'student', title: 'Student', desc: 'Standard student portal access' },
                    { role: 'faculty', title: 'Faculty', desc: 'Faculty portal & batch creator' },
                    { role: 'admin', title: 'Admin', desc: 'Full CMS & platform admin access' },
                    { role: 'evaluator', title: 'Mains Evaluator', desc: 'Restricted: Copy evaluation only' },
                    { role: 'content_manager', title: 'Content Manager', desc: 'Restricted: CA, NCERT, PYQ, Blogs' },
                    { role: 'counselor', title: 'Counselor / Sales', desc: 'Restricted: Leads, Chats & Orders' },
                  ].map((r) => (
                    <button
                      key={r.role}
                      type="button"
                      onClick={() => setEditUserForm(prev => ({ ...prev, role: r.role as UserProfile['role'] }))}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        editUserForm.role === r.role
                          ? 'bg-amber-500 text-slate-950 border-amber-600 font-black shadow-sm'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-amber-400'
                      }`}
                    >
                      <div className="font-extrabold text-xs">{r.title}</div>
                      <div className="text-[9px] opacity-80 mt-0.5 leading-tight">{r.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Account Details Form */}
              <div className="space-y-4">
                <h4 className="font-bold text-xs text-slate-900 dark:text-white uppercase tracking-wider border-b border-slate-100 dark:border-white/[0.06] pb-2">
                  Account Details & Information
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Full Name</label>
                    <input
                      type="text"
                      value={editUserForm.fullName || ''}
                      onChange={(e) => setEditUserForm(prev => ({ ...prev, fullName: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white font-bold"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Email Address</label>
                    <input
                      type="email"
                      value={editUserForm.email || ''}
                      onChange={(e) => setEditUserForm(prev => ({ ...prev, email: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Mobile Number</label>
                    <input
                      type="text"
                      value={editUserForm.mobile || ''}
                      onChange={(e) => setEditUserForm(prev => ({ ...prev, mobile: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-slate-400 uppercase">Institutional Roll Number</label>
                      <button
                        type="button"
                        onClick={() => {
                          const randomNum = Math.floor(1000 + Math.random() * 9000);
                          setEditUserForm(prev => ({ ...prev, rollNumber: `FA-2026-${randomNum}` }));
                        }}
                        className="text-[9px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        ⚡ Generate Roll
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. FA-2026-0001"
                      value={editUserForm.rollNumber || ''}
                      onChange={(e) => setEditUserForm(prev => ({ ...prev, rollNumber: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white font-mono font-bold"
                    />
                  </div>

                  {(editUserForm.role === 'student' || !editUserForm.role) && (
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[10px] font-bold text-slate-400 uppercase">Target Exam (Students Only)</label>
                      <input
                        type="text"
                        placeholder="e.g. 72nd BPSC Combined Competitive Exam"
                        value={editUserForm.targetExam || ''}
                        onChange={(e) => setEditUserForm(prev => ({ ...prev, targetExam: e.target.value }))}
                        className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white font-bold"
                      />
                    </div>
                  )}

                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[10px] font-bold text-slate-400 uppercase">Profile Photo / Avatar URL</label>
                    <div className="flex gap-2 items-center">
                      <input
                        type="text"
                        placeholder="https://example.com/avatar.jpg"
                        value={editUserForm.avatarUrl || ''}
                        onChange={(e) => setEditUserForm(prev => ({ ...prev, avatarUrl: e.target.value }))}
                        className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white font-mono"
                      />
                      {editUserForm.avatarUrl && (
                        <img src={editUserForm.avatarUrl} alt="Preview" className="w-9 h-9 rounded-xl object-cover shrink-0 border border-amber-500" />
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Dynamic Course & Test Series Enrollment Management */}
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <div className="flex justify-between items-center">
                  <h4 className="font-bold text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                    Assigned Programs & Test Series
                  </h4>
                  <span className="text-[10px] text-slate-400 font-semibold">
                    {selectedUserModal.enrollments?.length || 0} Programs Active
                  </span>
                </div>

                {/* Instant Program Assigner Controls */}
                <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-3">
                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider block">
                    + Assign New Course or Test Series
                  </span>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      id="assignCourseSelect"
                      className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white font-bold"
                    >
                      <option value="">-- Select Course or Test Series --</option>
                      {coursesList.map(c => (
                        <option key={c.id} value={c.id}>{c.title} ({c.category})</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        const selectEl = document.getElementById('assignCourseSelect') as HTMLSelectElement;
                        const courseId = selectEl?.value;
                        if (!courseId) {
                          alert('Please select a course or test series to assign.');
                          return;
                        }
                        try {
                          const res = await fetch(`${BACKEND_URL}/api/lms/admin/enrollments`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                            body: JSON.stringify({ userId: selectedUserModal.id, courseId })
                          });
                          const data = await res.json();
                          if (data.success) {
                            alert('Program assigned successfully to user!');
                            // Refresh users list
                            const usersRes = await fetch(`${BACKEND_URL}/api/auth/users`, { headers: getAdminAuthHeaders() });
                            const usersData = await usersRes.json();
                            setUsersList(usersData);
                            const updatedUser = usersData.find((u: UserProfile) => u.id === selectedUserModal.id);
                            if (updatedUser) setSelectedUserModal(updatedUser);
                          } else {
                            alert(`Failed to assign program: ${data.error || 'Already assigned'}`);
                          }
                        } catch (err) {
                          console.error(err);
                          alert('Connection error');
                        }
                      }}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs rounded-xl cursor-pointer shadow-xs whitespace-nowrap"
                    >
                      Assign Program
                    </button>
                  </div>
                </div>

                {/* Currently Assigned Enrollments List with Revoke Action */}
                <div className="space-y-2">
                  {(!selectedUserModal.enrollments || selectedUserModal.enrollments.length === 0) ? (
                    <p className="text-xs text-slate-400 italic p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                      No active course or test series assigned to this user yet.
                    </p>
                  ) : (
                    selectedUserModal.enrollments.map((enr, i) => (
                      <div key={i} className="p-3 bg-slate-50 dark:bg-slate-800/40 border border-slate-150 dark:border-white/5 rounded-2xl flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white">{enr.courseTitle}</div>
                          <div className="text-[10px] text-slate-400 font-mono">ID: {enr.courseId} • Status: {enr.paymentStatus}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800">
                            Active Access
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!confirm(`Revoke access to ${enr.courseTitle} for ${selectedUserModal.fullName}?`)) return;
                              try {
                                const res = await fetch(`${BACKEND_URL}/api/lms/admin/enrollments`, {
                                  method: 'DELETE',
                                  headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                                  body: JSON.stringify({ userId: selectedUserModal.id, courseId: enr.courseId })
                                });
                                const data = await res.json();
                                if (data.success) {
                                  alert('Access revoked successfully.');
                                  const usersRes = await fetch(`${BACKEND_URL}/api/auth/users`, { headers: getAdminAuthHeaders() });
                                  const usersData = await usersRes.json();
                                  setUsersList(usersData);
                                  const updatedUser = usersData.find((u: UserProfile) => u.id === selectedUserModal.id);
                                  if (updatedUser) setSelectedUserModal(updatedUser);
                                }
                              } catch (err) {
                                console.error(err);
                              }
                            }}
                            className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl cursor-pointer"
                            title="Revoke Access"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-6 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={async () => {
                  if (!confirm(`Are you sure you want to delete profile for ${selectedUserModal.fullName}?`)) return;
                  await fetch(`${BACKEND_URL}/api/auth/users/${selectedUserModal.id}`, { method: 'DELETE', headers: getAdminAuthHeaders() });
                  setUsersList(prev => prev.filter(u => u.id !== selectedUserModal.id));
                  setSelectedUserModal(null);
                }}
                className="px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-extrabold rounded-xl border border-red-200 transition-all cursor-pointer"
              >
                Delete Account
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedUserModal(null)}
                  className="px-4 py-2.5 border border-slate-300 dark:border-white/10 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await fetch(`${BACKEND_URL}/api/auth/users/${selectedUserModal.id}/profile`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                        body: JSON.stringify(editUserForm)
                      });
                      const data = await res.json();
                      if (data.success) {
                        setUsersList(prev => prev.map(u => u.id === selectedUserModal.id ? { ...u, ...editUserForm } as UserProfile : u));
                        setSelectedUserModal(null);
                        alert('User profile & role updated successfully!');
                      }
                    } catch (err) {
                      console.error('Failed saving user edit:', err);
                    }
                  }}
                  className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black rounded-xl shadow-md transition-all cursor-pointer"
                >
                  Save Changes & Role
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* FACULTY MEMBER ADD / EDIT POPUP MODAL */}
      {facultyModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl space-y-6 p-6 sm:p-8">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/[0.06] pb-4">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-600 bg-blue-50 dark:bg-blue-950/30 px-2.5 py-0.5 rounded-lg border border-blue-200">
                  Mentorship Board Manager
                </span>
                <h3 className="font-heading font-black text-xl text-slate-900 dark:text-white mt-1">
                  {facultyModal.data?.id ? 'Edit Faculty Profile' : 'Add New Faculty Member'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFacultyModal({ isOpen: false, data: null })}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Full Name</label>
                <input
                  type="text"
                  placeholder="e.g. Dr. Anand Kumar"
                  value={facultyModal.data?.name || ''}
                  onChange={(e) => setFacultyModal(prev => ({ ...prev, data: { ...prev.data, name: e.target.value } }))}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Designation / Role</label>
                  <input
                    type="text"
                    placeholder="Senior GS Faculty"
                    value={facultyModal.data?.role || ''}
                    onChange={(e) => setFacultyModal(prev => ({ ...prev, data: { ...prev.data, role: e.target.value } }))}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Experience</label>
                  <input
                    type="text"
                    placeholder="12+ Years"
                    value={facultyModal.data?.experience || ''}
                    onChange={(e) => setFacultyModal(prev => ({ ...prev, data: { ...prev.data, experience: e.target.value } }))}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Short Bio / Highlights</label>
                <textarea
                  rows={3}
                  placeholder="Former Civil Services Evaluator and Author of Bihar GS Digests..."
                  value={facultyModal.data?.bio || ''}
                  onChange={(e) => setFacultyModal(prev => ({ ...prev, data: { ...prev.data, bio: e.target.value } }))}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Photo / Avatar Image URL</label>
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    placeholder="https://example.com/faculty.jpg"
                    value={facultyModal.data?.avatar || ''}
                    onChange={(e) => setFacultyModal(prev => ({ ...prev, data: { ...prev.data, avatar: e.target.value } }))}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-mono text-slate-900 dark:text-white"
                  />
                  {facultyModal.data?.avatar && (
                    <img src={facultyModal.data.avatar} alt="Preview" className="w-10 h-10 rounded-xl object-cover shrink-0 border border-blue-500" />
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setFacultyModal({ isOpen: false, data: null })}
                className="px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!facultyModal.data?.name) { alert('Faculty name is required'); return; }
                  const isEdit = Boolean(facultyModal.data?.id);
                  const url = isEdit ? `${BACKEND_URL}/api/faculty/${facultyModal.data.id}` : `${BACKEND_URL}/api/faculty`;
                  const method = isEdit ? 'PUT' : 'POST';

                  try {
                    const res = await fetch(url, {
                      method,
                      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                      body: JSON.stringify(facultyModal.data)
                    });
                    const data = await res.json();
                    if (data.success || res.ok) {
                      setFacultyModal({ isOpen: false, data: null });
                      fetchCMSData();
                    } else {
                      alert(`Error saving faculty: ${data.error || 'Unknown error'}`);
                    }
                  } catch (err) {
                    console.error('Faculty save error:', err);
                  }
                }}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs rounded-xl shadow-md transition-all cursor-pointer"
              >
                Save Faculty Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOPPER & ACHIEVER ADD / EDIT POPUP MODAL */}
      {topperModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl space-y-6 p-6 sm:p-8">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/[0.06] pb-4">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 bg-amber-500/10 px-2.5 py-0.5 rounded-lg border border-amber-500/20">
                  Hall of Fame Manager
                </span>
                <h3 className="font-heading font-black text-xl text-slate-900 dark:text-white mt-1">
                  {topperModal.data?.id ? 'Edit Topper Details' : 'Add New BPSC Achiever'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTopperModal({ isOpen: false, data: null })}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Topper Full Name</label>
                <input
                  type="text"
                  placeholder="e.g. Aarav Kumar"
                  value={topperModal.data?.name || ''}
                  onChange={(e) => setTopperModal(prev => ({ ...prev, data: { ...prev.data, name: e.target.value } as ResultTopper }))}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Rank & Exam Session</label>
                  <input
                    type="text"
                    placeholder="Rank 04 - 69th BPSC"
                    value={topperModal.data?.rank || ''}
                    onChange={(e) => setTopperModal(prev => ({ ...prev, data: { ...prev.data, rank: e.target.value } as ResultTopper }))}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Service Allocated</label>
                  <input
                    type="text"
                    placeholder="Sub-Divisional Officer (SDO)"
                    value={topperModal.data?.service || ''}
                    onChange={(e) => setTopperModal(prev => ({ ...prev, data: { ...prev.data, service: e.target.value } as ResultTopper }))}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase">Topper Photo URL</label>
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    placeholder="https://example.com/topper.jpg"
                    value={topperModal.data?.photo || ''}
                    onChange={(e) => setTopperModal(prev => ({ ...prev, data: { ...prev.data, photo: e.target.value } as ResultTopper }))}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl outline-none font-mono text-slate-900 dark:text-white"
                  />
                  {topperModal.data?.photo && (
                    <img src={topperModal.data.photo} alt="Preview" className="w-10 h-10 rounded-full object-cover shrink-0 border-2 border-amber-500" />
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setTopperModal({ isOpen: false, data: null })}
                className="px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!topperModal.data?.name) { alert('Topper name is required'); return; }
                  const isEdit = Boolean(topperModal.data?.id);
                  const url = isEdit ? `${BACKEND_URL}/api/results/${topperModal.data.id}` : `${BACKEND_URL}/api/results`;
                  const method = isEdit ? 'PUT' : 'POST';

                  try {
                    const res = await fetch(url, {
                      method,
                      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                      body: JSON.stringify({
                        name: topperModal.data.name,
                        rank: topperModal.data.rank || 'Rank 01',
                        exam: topperModal.data.exam || 'BPSC',
                        service: topperModal.data.service || 'SDO',
                        photo: topperModal.data.photo || ''
                      })
                    });
                    const data = await res.json();
                    if (data.success || res.ok) {
                      setTopperModal({ isOpen: false, data: null });
                      fetchCMSData();
                    } else {
                      alert(`Error saving topper: ${data.error || 'Unknown error'}`);
                    }
                  } catch (err) {
                    console.error('Topper save error:', err);
                  }
                }}
                className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl shadow-md transition-all cursor-pointer"
              >
                Save Topper Details
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
