/* eslint-disable @next/next/no-img-element */
'use client'

import { useState, useEffect, Suspense, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { adminFetch, adminHeaders } from '@/utils/adminAuth'
import { slugFromText } from '@/utils/slug'
import { 
  ArrowLeft, Save, Upload, 
  Bold, Italic, Underline, Heading1, Heading2, Heading3, 
  List, ListOrdered, Quote, Link as LinkIcon, Sparkles, Paintbrush, Table 
} from 'lucide-react'
import { notify } from '@/utils/notify';

// ─── Markdown-to-HTML parser solution to initialize existing markdown & table posts ───
function parseMarkdownToHtml(content: string): string {
  if (!content) return ''
  if (/<[a-z][\s\S]*>/i.test(content)) return content

  let html = content
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>')
  html = html.replace(/_(.*?)_/g, '<em>$1</em>')
  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>')
  html = html.replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')

  const lines = html.split('\n')
  const processedLines: string[] = []
  let inList = false
  let inOList = false
  let inTable = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()

    // Table parsing (Markdown pipes | or Tab-separated columns)
    if (line.startsWith('|') && line.endsWith('|')) {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (inOList) { processedLines.push('</ol>'); inOList = false }
      
      // Skip markdown table delimiter line |---|---|
      if (/^\|[\s-:]+\|[\s-:]+\|/.test(line)) {
        continue
      }

      const cells = line.split('|').map(c => c.trim()).filter((_, idx, arr) => idx > 0 && idx < arr.length - 1)
      if (!inTable) {
        processedLines.push('<table class="w-full my-6 border-collapse rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-sm text-left">')
        processedLines.push('<thead><tr>' + cells.map(c => `<th class="p-3 font-bold border-b border-r border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800">${c}</th>`).join('') + '</tr></thead>')
        processedLines.push('<tbody>')
        inTable = true
      } else {
        processedLines.push('<tr>' + cells.map(c => `<td class="p-3 border-b border-r border-slate-100 dark:border-white/5">${c}</td>`).join('') + '</tr>')
      }
      continue
    } else if (inTable) {
      processedLines.push('</tbody></table>')
      inTable = false
    }

    if (/^---$/.test(line)) {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (inOList) { processedLines.push('</ol>'); inOList = false }
      processedLines.push('<hr />')
      continue
    }

    if (/^#\s+(.*)$/.test(line)) {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (inOList) { processedLines.push('</ol>'); inOList = false }
      processedLines.push(`<h1>${line.replace(/^#\s+/, '')}</h1>`)
      continue
    }
    if (/^##\s+(.*)$/.test(line)) {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (inOList) { processedLines.push('</ol>'); inOList = false }
      processedLines.push(`<h2>${line.replace(/^##\s+/, '')}</h2>`)
      continue
    }
    if (/^###\s+(.*)$/.test(line)) {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (inOList) { processedLines.push('</ol>'); inOList = false }
      processedLines.push(`<h3>${line.replace(/^###\s+/, '')}</h3>`)
      continue
    }

    if (/^>\s+(.*)$/.test(line)) {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (inOList) { processedLines.push('</ol>'); inOList = false }
      processedLines.push(`<blockquote>${line.replace(/^>\s+/, '')}</blockquote>`)
      continue
    }

    if (/^[-*]\s+(.*)$/.test(line)) {
      if (inOList) { processedLines.push('</ol>'); inOList = false }
      if (!inList) {
        processedLines.push('<ul>')
        inList = true
      }
      processedLines.push(`<li>${line.replace(/^[-*]\s+/, '')}</li>`)
      continue
    }

    if (/^\d+\.\s+(.*)$/.test(line)) {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (!inOList) {
        processedLines.push('<ol>')
        inOList = true
      }
      processedLines.push(`<li>${line.replace(/^\d+\.\s+/, '')}</li>`)
      continue
    }

    if (line === '') {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (inOList) { processedLines.push('</ol>'); inOList = false }
    } else {
      if (inList) { processedLines.push('</ul>'); inList = false }
      if (inOList) { processedLines.push('</ol>'); inOList = false }
      processedLines.push(`<p>${line}</p>`)
    }
  }

  if (inList) processedLines.push('</ul>')
  if (inOList) processedLines.push('</ol>')
  if (inTable) processedLines.push('</tbody></table>')

  return processedLines.join('\n')
}

// ─── Custom Premium WYSIWYG Editor ───
interface RichTextEditorProps {
  value: string
  onChange: (html: string) => void
}

function RichTextEditor({ value, onChange }: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  const isFirstLoad = useRef(true)

  useEffect(() => {
    if (editorRef.current && isFirstLoad.current && value) {
      editorRef.current.innerHTML = parseMarkdownToHtml(value)
      isFirstLoad.current = false
    }
  }, [value])

  const handleInput = () => {
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML)
    }
  }

  const execCmd = (command: string, val: string = '') => {
    document.execCommand(command, false, val)
    handleInput()
  }

  const insertLink = () => {
    const url = prompt('Enter link URL (e.g., https://example.com):')
    if (url) {
      execCmd('createLink', url)
    }
  }

  const colors = [
    { name: 'Default', value: 'inherit' },
    { name: 'Primary Blue', value: '#3b82f6' },
    { name: 'Emerald Green', value: '#10b981' },
    { name: 'Violet Purple', value: '#8b5cf6' },
    { name: 'Amber Yellow', value: '#f59e0b' },
    { name: 'Rose Red', value: '#f43f5e' }
  ]

  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleInlineImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000'
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', headers: adminHeaders(), body: fd })
      const data = await res.json()
      if (data.success && data.url) {
        const imgHtml = `<figure class="my-6 text-center"><img src="${data.url}" alt="Blog Image" class="w-full max-h-[450px] object-contain rounded-2xl shadow-md border border-slate-200/80 dark:border-white/10 mx-auto" /></figure><p><br></p>`
        execCmd('insertHTML', imgHtml)
      } else {
        notify(data.error || 'Failed uploading inline image')
      }
    } catch {
      notify('Failed uploading inline image')
    }
  }

  const promptInlineImage = () => {
    const url = prompt('Enter Image URL or click OK to upload from device:')
    if (url && url.trim()) {
      const imgHtml = `<figure class="my-6 text-center"><img src="${url.trim()}" alt="Blog Image" class="w-full max-h-[450px] object-contain rounded-2xl shadow-md border border-slate-200/80 dark:border-white/10 mx-auto" /></figure><p><br></p>`
      execCmd('insertHTML', imgHtml)
    } else if (url === '') {
      fileInputRef.current?.click()
    }
  }

  return (
    <div className="rounded-xl border border-border/40 bg-card overflow-hidden shadow-lg transition-all focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary/40">
      {/* Hidden File Input for Inline Images */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleInlineImageUpload}
        className="hidden"
      />

      {/* Premium Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/40 bg-muted/20 p-3">
        <button
          type="button"
          onClick={() => execCmd('bold')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Bold"
        >
          <Bold className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => execCmd('italic')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Italic"
        >
          <Italic className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => execCmd('underline')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Underline"
        >
          <Underline className="h-4 w-4" />
        </button>

        <div className="h-5 w-[1px] bg-border/50 mx-1" />

        <button
          type="button"
          onClick={() => execCmd('formatBlock', '<h1>')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Heading 1"
        >
          <Heading1 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => execCmd('formatBlock', '<h2>')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Heading 2"
        >
          <Heading2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => execCmd('formatBlock', '<h3>')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Heading 3"
        >
          <Heading3 className="h-4 w-4" />
        </button>

        <div className="h-5 w-[1px] bg-border/50 mx-1" />

        <button
          type="button"
          onClick={() => execCmd('insertUnorderedList')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Bullet List"
        >
          <List className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => execCmd('insertOrderedList')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Numbered List"
        >
          <ListOrdered className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => execCmd('formatBlock', '<blockquote>')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Blockquote"
        >
          <Quote className="h-4 w-4" />
        </button>

        <div className="h-5 w-[1px] bg-border/50 mx-1" />

        <button
          type="button"
          onClick={insertLink}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Insert Link"
        >
          <LinkIcon className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            const tableHtml = `<table class="w-full my-6 border-collapse rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-sm text-left"><thead class="bg-slate-100 dark:bg-slate-800"><tr><th class="p-3 font-bold border-b border-r border-slate-200 dark:border-white/10">Feature</th><th class="p-3 font-bold border-b border-slate-200 dark:border-white/10">Details</th></tr></thead><tbody><tr><td class="p-3 border-b border-r border-slate-100 dark:border-white/5">Item 1</td><td class="p-3 border-b border-slate-100 dark:border-white/5">Description 1</td></tr><tr><td class="p-3 border-b border-r border-slate-100 dark:border-white/5">Item 2</td><td class="p-3 border-b border-slate-100 dark:border-white/5">Description 2</td></tr></tbody></table><p><br></p>`
            execCmd('insertHTML', tableHtml)
          }}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer flex items-center gap-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold text-xs px-2.5 py-1"
          title="Insert Structured Table"
        >
          <Table className="h-3.5 w-3.5" />
          <span>Insert Table</span>
        </button>
        <button
          type="button"
          onClick={promptInlineImage}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer flex items-center gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold text-xs px-2.5 py-1"
          title="Insert Inline Image (Add multiple images anywhere in article)"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Insert Image</span>
        </button>
        <button
          type="button"
          onClick={() => execCmd('removeFormat')}
          className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          title="Clear Formatting"
        >
          <Sparkles className="h-4 w-4" />
        </button>

        <div className="h-5 w-[1px] bg-border/50 mx-1" />

        {/* Custom Text Color Picker */}
        <div className="flex items-center gap-1.5 rounded bg-background border border-border/40 px-2 py-1">
          <Paintbrush className="h-3.5 w-3.5 text-muted-foreground" />
          <select
            onChange={(e) => execCmd('foreColor', e.target.value)}
            className="bg-transparent text-xs text-muted-foreground outline-none cursor-pointer border-none"
            title="Text Color"
            defaultValue="inherit"
          >
            {colors.map((c) => (
              <option key={c.value} value={c.value} className="text-foreground bg-card" style={{ color: c.value === 'inherit' ? 'currentColor' : c.value }}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Editor Content Area utilizing the newly configured custom .prose rules */}
      <div
        ref={editorRef}
        contentEditable
        onInput={handleInput}
        className="prose min-h-[500px] max-h-[700px] overflow-y-auto bg-background/50 p-6 outline-none focus:outline-none dark:prose-invert"
      />
    </div>
  )
}

function BlogEditorForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const postId = searchParams.get('id')

  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(!!postId)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

  const [uploadingAuthorPhoto, setUploadingAuthorPhoto] = useState(false)
  const [activeLangTab, setActiveLangTab] = useState<'en' | 'hi'>('en')

  const [formData, setFormData] = useState({
    id: '',
    title: '',
    title_hi: '',
    slug: '',
    blurb: '',
    blurb_hi: '',
    content: '',
    content_hi: '',
    category: 'Strategy & Guidance',
    author_name: 'Final Attempt Team',
    author_image: '',
    imageUrl: '',
    status: 'draft',
    language: 'en',
    publish_target: 'both',
    seoTitle: '',
    seoDescription: '',
    seoKeywords: '',
    publishDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    readTime: '5 min read'
  })

  useEffect(() => {
    if (postId) {
      fetch(`${BACKEND_URL}/api/blogs?includeDrafts=true`, { headers: adminHeaders() })
        .then(res => res.json())
        .then(list => {
          if (Array.isArray(list)) {
            const post = list.find((p: { id: string }) => p.id === postId)
            if (post) {
              setFormData({
                id: post.id || '',
                title: post.title || '',
                title_hi: post.title_hi || '',
                slug: post.slug || '',
                blurb: post.blurb || post.excerpt || '',
                blurb_hi: post.blurb_hi || '',
                content: post.content || '',
                content_hi: post.content_hi || '',
                category: post.category || 'Strategy & Guidance',
                author_name: post.author_name || post.author || 'Final Attempt Team',
                author_image: post.author_image || post.authorImage || '',
                imageUrl: post.imageUrl || post.cover_image_url || '',
                status: post.status || 'published',
                language: post.language || (post.title_hi ? 'bilingual' : 'en'),
                publish_target: post.publish_target || post.publishTarget || 'both',
                seoTitle: post.seoTitle || post.seo_title || '',
                seoDescription: post.seoDescription || post.seo_description || '',
                seoKeywords: post.seoKeywords || '',
                publishDate: post.publishDate || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
                readTime: post.readTime || '5 min read'
              })
            }
          }
        })
        .catch(err => console.error(err))
        .finally(() => setFetching(false))
    }
  }, [postId, BACKEND_URL])

  const generateUnicodeSlug = (text: string) => {
    return (text || '')
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, '')
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
    
    if (name === 'title' && (!formData.slug || formData.slug.startsWith('blog-') || (!postId && formData.slug === slugFromText(formData.title)))) {
      setFormData(prev => ({ 
        ...prev, 
        slug: slugFromText(value) 
      }))
    }
  }

  const handleWysiwygChange = (htmlContent: string) => {
    setFormData(prev => ({ ...prev, content: htmlContent }))
  }

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)
    setError(null)
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', headers: adminHeaders(), body: fd });
      const data = await res.json();
      if (data.success && data.url) {
        setFormData(prev => ({ ...prev, imageUrl: data.url }))
      } else {
        throw new Error(data.error || 'Upload failed');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setError(`Upload failed: ${msg}`)
    } finally {
      setUploading(false)
    }
  }

  const handleAuthorPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadingAuthorPhoto(true)
    setError(null)
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', headers: adminHeaders(), body: fd });
      const data = await res.json();
      if (data.success && data.url) {
        setFormData(prev => ({ ...prev, author_image: data.url }))
      } else {
        throw new Error(data.error || 'Upload failed');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setError(`Author photo upload failed: ${msg}`)
    } finally {
      setUploadingAuthorPhoto(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent, isPublishing: boolean = false) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const stripHtml = (html: string) => (html || '').replace(/<[^>]*>?/gm, '').replace(/\s+/g, ' ').trim();
    const slugifiedTitle = slugFromText(formData.title) || slugFromText(formData.title_hi) || slugFromText(formData.category);
    const userSlug = (formData.slug || '').trim();
    const isGenericSlug = userSlug.startsWith('blog-') && /\d+$/.test(userSlug);
    const finalSlug = (userSlug && !isGenericSlug) ? generateUnicodeSlug(userSlug) : (slugifiedTitle || `article-${Date.now()}`);

    const autoSeoTitle = (formData.seoTitle || '').trim() || `${formData.title || formData.title_hi || 'Blog Post'} | Final Attempt`;
    const autoSeoDesc = (formData.seoDescription || '').trim() || (formData.blurb || formData.blurb_hi || stripHtml(formData.content || formData.content_hi || '')).slice(0, 155);
    const autoSeoKeywords = (formData.seoKeywords || '').trim() || `${formData.title || ''}, ${formData.category || 'Strategy'}, BPSC Prelims, BPSC Mains, Civil Services, Final Attempt`;

    const finalData = {
      ...formData,
      id: formData.id || `blog-${Date.now()}`,
      slug: finalSlug,
      author_name: (formData.author_name || 'Final Attempt Team').trim(),
      author_image: (formData.author_image || '').trim(),
      status: isPublishing ? 'published' : formData.status,
      seoTitle: autoSeoTitle,
      seoDescription: autoSeoDesc,
      seoKeywords: autoSeoKeywords,
      canonicalUrl: `https://finalattemptias.com/blog/${finalSlug}`
    }
    
    try {
      const method = postId ? 'PUT' : 'POST';
      const url = postId ? `${BACKEND_URL}/api/blogs/${postId}` : `${BACKEND_URL}/api/blogs`;

      const res = await adminFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(finalData)
      })
      
      if (!res.ok) throw new Error('Failed to save blog post')
      
      router.push('/blog')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  if (fetching) return <div className="p-8 text-center text-slate-500 font-semibold animate-pulse">Loading blog post data...</div>

  return (
    <form className="max-w-6xl mx-auto space-y-8 pb-24 px-4 sm:px-6 lg:px-8">
      {/* Header bar with spacious styling */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/40 pb-6">
        <div className="flex items-center gap-4">
          <Link href="/admin/blog" className="rounded-xl border border-border/50 bg-background p-2.5 hover:bg-muted text-muted-foreground hover:text-foreground transition-all">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">{postId ? 'Edit Post' : 'New Post'}</h1>
            <p className="text-sm text-muted-foreground mt-0.5">{formData.status === 'published' ? '🟢 This post is live on the marketing site.' : '⚪ Saved as draft.'}</p>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          {error && <span className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-1.5 font-medium">{error}</span>}
          <button 
            type="button" 
            onClick={(e) => handleSubmit(e, false)}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-muted transition-all active:scale-[0.98] cursor-pointer"
          >
            <Save className="h-4 w-4" /> Save Draft
          </button>
          <button 
            type="button" 
            onClick={(e) => handleSubmit(e, true)}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover transition-all shadow-lg shadow-primary/25 active:scale-[0.98] cursor-pointer"
          >
            Publish
          </button>
        </div>
      </div>

      {/* Modern, Spacious 3-Column Grid utilizing empty space efficiently */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Main Content Area: Spans 8 Columns for wide reading view */}
        <div className="lg:col-span-8 space-y-6">
          {/* Language Switcher Tab Bar */}
          <div className="flex items-center justify-between bg-card/60 border border-border/40 p-2 rounded-2xl">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveLangTab('en')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeLangTab === 'en'
                    ? 'bg-primary text-primary-foreground shadow-md'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                English Article
              </button>
              <button
                type="button"
                onClick={() => setActiveLangTab('hi')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeLangTab === 'hi'
                    ? 'bg-amber-500 text-slate-950 font-black shadow-md'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                <span>Hindi Article (हिन्दी - Optional)</span>
                {formData.title_hi && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>}
              </button>
            </div>

            {activeLangTab === 'hi' && (
              <span className="text-[11px] font-semibold text-amber-500 bg-amber-500/10 border border-amber-500/20 px-3 py-1 rounded-xl">
                ⚡ Optional: If empty, AI dynamically translates English!
              </span>
            )}
          </div>

          <div className="rounded-2xl border border-border/40 bg-card/50 backdrop-blur-md p-6 space-y-6 shadow-xl shadow-primary/5">
            {activeLangTab === 'en' ? (
              <>
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">English Post Title</label>
                  <input 
                    name="title" 
                    value={formData.title || ''} 
                    onChange={handleChange} 
                    placeholder="Enter a highly engaging, SEO-rich title..." 
                    required
                    className="w-full text-2xl sm:text-3xl font-extrabold rounded-xl border border-border/60 bg-background/50 px-5 py-4 text-foreground focus:border-primary focus:ring-1 focus:ring-primary/40 outline-none transition-all" 
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">English Content (Rich-Text WYSIWYG Editor)</label>
                  <RichTextEditor 
                    value={formData.content || ''} 
                    onChange={handleWysiwygChange} 
                  />
                </div>
                
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">English Card Excerpt / Blurb</label>
                  <textarea 
                    name="blurb" 
                    value={formData.blurb || ''} 
                    onChange={handleChange} 
                    placeholder="A compelling, short summary to show on the blog feed grid..." 
                    className="w-full h-24 rounded-xl border border-border/60 bg-background/50 px-5 py-4 text-sm text-foreground focus:border-primary focus:ring-1 focus:ring-primary/40 outline-none resize-none transition-all leading-relaxed" 
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-2">
                    <span>Hindi Post Title (हिन्दी शीर्षक - Optional)</span>
                  </label>
                  <input 
                    name="title_hi" 
                    value={formData.title_hi || ''} 
                    onChange={handleChange} 
                    placeholder="Enter custom Hindi title (उदा. बीपीएससी तैयारी की सर्वश्रेष्ठ रणनीति)..." 
                    className="w-full text-2xl sm:text-3xl font-extrabold rounded-xl border border-amber-500/40 bg-background/50 px-5 py-4 text-foreground focus:border-amber-500 focus:ring-1 focus:ring-amber-500/40 outline-none transition-all" 
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Hindi Content (हिन्दी लेख - Optional WYSIWYG Editor)
                  </label>
                  <RichTextEditor 
                    value={formData.content_hi || ''} 
                    onChange={(html) => setFormData(prev => ({ ...prev, content_hi: html }))} 
                  />
                </div>
                
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Hindi Card Excerpt / Blurb (हिन्दी संक्षेप - Optional)
                  </label>
                  <textarea 
                    name="blurb_hi" 
                    value={formData.blurb_hi || ''} 
                    onChange={handleChange} 
                    placeholder="Hindi card excerpt for blog listing..." 
                    className="w-full h-24 rounded-xl border border-amber-500/40 bg-background/50 px-5 py-4 text-sm text-foreground focus:border-amber-500 focus:ring-1 focus:ring-amber-500/40 outline-none resize-none transition-all leading-relaxed" 
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Sidebar Settings Area: Spans 4 Columns */}
        <div className="lg:col-span-4 space-y-6">
          {/* Publishing Settings Card */}
          <div className="rounded-2xl border border-border/40 bg-card/50 backdrop-blur-md p-6 space-y-4 shadow-xl shadow-primary/5">
            <h3 className="font-bold text-lg text-foreground border-b border-border/40 pb-2">Publishing Settings</h3>
            
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-amber-500">Primary Article Language</label>
              <select 
                name="language" 
                value={formData.language || 'en'} 
                onChange={handleChange}
                className="w-full rounded-xl border border-amber-500/40 bg-background/50 px-4 py-3 text-sm text-foreground focus:border-amber-500 outline-none transition-all font-bold cursor-pointer" 
              >
                <option value="en">English Primary (Dynamic AI Hindi Fallback)</option>
                <option value="hi">Hindi Primary (हिन्दी)</option>
                <option value="bilingual"> Bilingual (Authored English & Authored Hindi)</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-primary">Where Do You Want To Publish?</label>
              <select 
                name="publish_target" 
                value={formData.publish_target || 'both'} 
                onChange={handleChange}
                className="w-full rounded-xl border-2 border-primary bg-background/50 px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all font-black cursor-pointer shadow-xs" 
              >
                <option value="both">Both English & Hindi Pages (/blog & /blog-hindi)</option>
                <option value="hindi">Hindi Page Only (/blog-hindi)</option>
                <option value="english">English Page Only (/blog)</option>
              </select>

              {/* Prominent Visual Destination Badge */}
              <div className="p-3 bg-muted/40 rounded-xl border border-primary/30 flex items-center justify-between text-xs mt-2">
                <span className="font-bold text-muted-foreground text-[11px]">Upload Destination:</span>
                {(formData.publish_target === 'hindi') ? (
                  <span className="px-2.5 py-1 rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400 font-black text-[11px] border border-orange-500/30">
                    ONLY on /blog-hindi
                  </span>
                ) : (formData.publish_target === 'english') ? (
                  <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 font-black text-[11px] border border-blue-500/30">
                    ONLY on /blog
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black text-[11px] border border-emerald-500/30">
                    BOTH /blog &amp; /blog-hindi
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">URL Slug</label>
              <input 
                name="slug" 
                value={formData.slug || ''} 
                onChange={handleChange} 
                className="w-full rounded-xl border border-border/60 bg-background/50 px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all" 
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Category</label>
              <input 
                name="category" 
                value={formData.category || ''} 
                onChange={handleChange} 
                className="w-full rounded-xl border border-border/60 bg-background/50 px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all" 
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Author Name (Optional)</label>
              <input 
                name="author_name" 
                value={formData.author_name || ''} 
                onChange={handleChange} 
                placeholder="e.g. Final Attempt Team or Author Name"
                className="w-full rounded-xl border border-border/60 bg-background/50 px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all" 
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Author Photo / Avatar (Optional)</label>
              <div className="flex gap-2">
                <input 
                  name="author_image" 
                  value={formData.author_image || ''} 
                  onChange={handleChange} 
                  placeholder="https://... or upload photo"
                  className="flex-1 rounded-xl border border-border/60 bg-background/50 px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all font-mono text-xs" 
                />
                <label className={`flex cursor-pointer items-center justify-center rounded-xl border border-border/60 bg-muted px-4 transition-colors hover:bg-muted/80 ${uploadingAuthorPhoto ? 'opacity-50 cursor-not-allowed' : ''}`}>
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    onChange={handleAuthorPhotoUpload}
                    disabled={uploadingAuthorPhoto}
                  />
                </label>
              </div>
              {uploadingAuthorPhoto && <p className="text-xs text-primary animate-pulse">Uploading author photo...</p>}
              {formData.author_image && (
                <div className="flex items-center gap-3 pt-2 p-2 bg-muted/20 border border-border/40 rounded-xl">
                  <img src={formData.author_image} alt="Author Avatar Preview" className="w-10 h-10 rounded-full object-cover border border-amber-500/40 shadow-xs" />
                  <span className="text-xs font-bold text-muted-foreground">Author Photo Preview</span>
                </div>
              )}
            </div>
            
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cover Image</label>
              <div className="flex gap-2">
                <input 
                  name="imageUrl" 
                  value={formData.imageUrl || ''} 
                  onChange={handleChange} 
                  placeholder="https://..."
                  className="flex-1 rounded-xl border border-border/60 bg-background/50 px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all" 
                />
                <label className={`flex cursor-pointer items-center justify-center rounded-xl border border-border/60 bg-muted px-4 transition-colors hover:bg-muted/80 ${uploading ? 'opacity-50 cursor-not-allowed' : ''}`}>
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    onChange={handleImageUpload}
                    disabled={uploading}
                  />
                </label>
              </div>
              {uploading && <p className="text-xs text-primary animate-pulse">Uploading image...</p>}
              {formData.imageUrl && (
                <div className="relative mt-3 rounded-xl overflow-hidden border border-border/60 aspect-video group">
                  <img src={formData.imageUrl} alt="Cover Preview" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                </div>
              )}
            </div>
          </div>

          {/* SEO Meta Data Card */}
          <div className="rounded-2xl border border-border/40 bg-card/50 backdrop-blur-md p-6 space-y-4 shadow-xl shadow-primary/5">
            <h3 className="font-bold text-lg text-foreground border-b border-border/40 pb-2">SEO Optimization</h3>
            
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Meta Title</label>
              <input 
                name="seoTitle" 
                value={formData.seoTitle || ''} 
                onChange={handleChange} 
                placeholder="Title search engines display..."
                className="w-full rounded-xl border border-border/60 bg-background/50 px-4 py-3 text-sm text-foreground focus:border-primary outline-none transition-all" 
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Meta Description</label>
              <textarea 
                name="seoDescription" 
                value={formData.seoDescription || ''} 
                onChange={handleChange} 
                placeholder="Brief summary search engines list in results..."
                className="w-full h-24 rounded-xl border border-border/60 bg-background/50 px-4 py-3 text-sm text-foreground focus:border-primary outline-none resize-none transition-all leading-relaxed" 
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  )
}

export default function BlogEditorPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-muted-foreground">Loading editor...</div>}>
      <BlogEditorForm />
    </Suspense>
  )
}
