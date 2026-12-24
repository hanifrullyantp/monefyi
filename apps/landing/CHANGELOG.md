# Changelog

All notable changes to Monefyi Planner will be documented in this file.

## [Unreleased] - 2026-12-24 - Content Hub hardening

- Added Drive folder sync, OAuth refresh handling, paused first-install queue defaults, and stale Studio job recovery for the admin content hub.
- Moved Content Hub cron dispatch to Supabase `pg_cron` with a Vault-backed fixed URL and bearer secret prerequisite; production deployment and credentials remain unverified.

## [2.0.0] - 2026-01-15 - PREMIUM EDITION 🚀

### 🎨 Major Design Overhaul

#### Glassmorphism & Premium Effects
- ✨ **NEW**: Glassmorphism effects di navbar, cards, dan floating elements
- ✨ **NEW**: Premium backdrop blur dengan transparency
- ✨ **NEW**: Multi-layer shadow system (shadow-premium, shadow-glow)
- ✨ **NEW**: Inner glow effects untuk depth
- ✨ **NEW**: Glass morphism untuk light & dark themes

#### Advanced Gradients
- ✨ **NEW**: Animated mesh gradients dengan smooth transitions
- ✨ **NEW**: Radial gradients untuk background depth
- ✨ **NEW**: Text gradient effects dengan shimmer animations
- ✨ **NEW**: Premium button gradients dengan glow hover states
- ✨ **NEW**: Multi-stop gradient backgrounds

#### Premium Animations
- ✨ **NEW**: Parallax scrolling di hero section
- ✨ **NEW**: Floating orbs dengan smooth motion
- ✨ **NEW**: 3D card hover effects dengan transform
- ✨ **NEW**: Shimmer text animations
- ✨ **NEW**: Smooth micro-interactions di semua buttons
- ✨ **NEW**: Glow pulse animations
- ✨ **NEW**: Reveal on scroll animations
- ✨ **NEW**: Premium button shine effects

### 💬 New Features

#### Live Chat Widget
- ✨ **NEW**: Floating chat button dengan notification badge
- ✨ **NEW**: Full-featured chat interface dengan glassmorphism
- ✨ **NEW**: Mona AI Assistant dengan auto-reply
- ✨ **NEW**: Quick reply buttons untuk common questions
- ✨ **NEW**: Typing indicators dengan animated dots
- ✨ **NEW**: Message timestamps
- ✨ **NEW**: Smooth animations untuk open/close
- ✨ **NEW**: Mobile responsive chat window
- ✨ **NEW**: Minimize functionality
- ✨ **NEW**: Gradient header dengan live status

#### Premium Hero Section
- ✨ **NEW**: PremiumHeroSection dengan parallax effects
- ✨ **NEW**: Animated mesh gradient background
- ✨ **NEW**: Floating stats cards dengan glassmorphism
- ✨ **NEW**: Live dashboard preview dengan real-time data
- ✨ **NEW**: Animated progress bars
- ✨ **NEW**: Social proof dengan avatar cluster
- ✨ **NEW**: Premium CTA buttons dengan glow effects
- ✨ **NEW**: Scroll-based parallax animations
- ✨ **NEW**: Floating orbs untuk visual depth

### 🎯 Enhanced Components

#### Navigation
- 💎 **ENHANCED**: Glass navbar dengan premium backdrop blur
- 💎 **ENHANCED**: Smooth indicator animation menggunakan layoutId
- 💎 **ENHANCED**: Gradient CTA button dengan shine effect
- 💎 **ENHANCED**: Auto-hide on scroll down behavior
- 💎 **ENHANCED**: Premium shadows & borders

#### Typography
- 💎 **ENHANCED**: Inter font untuk display headings
- 💎 **ENHANCED**: Plus Jakarta Sans untuk body text
- 💎 **ENHANCED**: Better font hierarchy
- 💎 **ENHANCED**: Improved line heights & spacing
- 💎 **ENHANCED**: Text gradient utilities

#### Color System
- 💎 **ENHANCED**: Extended emerald palette (50-950)
- 💎 **ENHANCED**: Extended slate palette untuk neutrals
- 💎 **ENHANCED**: Amber accents untuk highlights
- 💎 **ENHANCED**: Better contrast ratios
- 💎 **ENHANCED**: Accessibility improvements

### 🎨 CSS Utilities

#### New Pattern Classes
```css
.dot-pattern          - Subtle dot background
.grid-pattern         - Grid overlay pattern
.mesh-gradient        - Animated mesh gradient
```

#### Glass Effects
```css
.glass                - Light glassmorphism
.glass-dark           - Dark glassmorphism
```

#### Premium Gradients
```css
.gradient-premium     - Emerald gradient
.gradient-gold        - Gold gradient
.gradient-radial      - Radial gradient overlay
```

#### Text Effects
```css
.text-gradient        - Static gradient text
.text-shimmer         - Animated shimmer effect
```

#### Shadow System
```css
.shadow-premium       - Multi-layer premium shadow
.shadow-glow          - Glowing shadow effect
.shadow-inner-glow    - Inner glow for depth
```

#### Animation Classes
```css
.animate-float        - Smooth floating
.animate-glow         - Pulsing glow
.animate-bounce-slow  - Slow bounce
.btn-premium          - Button with shine
.card-3d              - 3D hover effect
.reveal               - Scroll reveal
```

### 🎭 Animation Improvements

#### Framer Motion
- 💎 **ENHANCED**: Spring animations untuk smooth feel
- 💎 **ENHANCED**: Stagger animations untuk lists
- 💎 **ENHANCED**: Layout animations dengan layoutId
- 💎 **ENHANCED**: Scroll-triggered animations
- 💎 **ENHANCED**: Gesture animations (hover, tap)

#### CSS Animations
- ✨ **NEW**: meshMove keyframes untuk gradient
- ✨ **NEW**: shimmer keyframes untuk text
- ✨ **NEW**: particleFloat untuk background
- ✨ **NEW**: glow keyframes untuk pulsing
- 💎 **ENHANCED**: Smoother float animations
- 💎 **ENHANCED**: Better easing functions

### 📱 UX Improvements

#### Interactions
- 💎 **ENHANCED**: Smoother transitions (300-500ms)
- 💎 **ENHANCED**: Better hover states
- 💎 **ENHANCED**: Tactile click feedback
- 💎 **ENHANCED**: Loading states
- 💎 **ENHANCED**: Error states
- 💎 **ENHANCED**: Success states

#### Responsiveness
- 💎 **ENHANCED**: Better mobile layouts
- 💎 **ENHANCED**: Touch-optimized buttons
- 💎 **ENHANCED**: Adaptive spacing
- 💎 **ENHANCED**: Fluid typography
- 💎 **ENHANCED**: Mobile-first approach

### 🎨 Visual Polish

#### Scrollbar
- ✨ **NEW**: Premium custom scrollbar
- ✨ **NEW**: Gradient scrollbar thumb
- ✨ **NEW**: Smooth hover states
- ✨ **NEW**: Better track styling

#### Spacing
- 💎 **ENHANCED**: Consistent spacing scale
- 💎 **ENHANCED**: Better rhythm
- 💎 **ENHANCED**: Improved whitespace
- 💎 **ENHANCED**: Section padding refinements

#### Borders & Radius
- 💎 **ENHANCED**: Larger border radius (xl, 2xl, 3xl)
- 💎 **ENHANCED**: Subtle border colors
- 💎 **ENHANCED**: Gradient borders option

### 🔧 Technical Improvements

#### Performance
- ⚡ **OPTIMIZED**: Reduced animation overhead
- ⚡ **OPTIMIZED**: Better CSS specificity
- ⚡ **OPTIMIZED**: Lazy loading components
- ⚡ **OPTIMIZED**: Code splitting
- ⚡ **OPTIMIZED**: Image optimization

#### Code Quality
- 🔧 **IMPROVED**: TypeScript strict mode
- 🔧 **IMPROVED**: Better type definitions
- 🔧 **IMPROVED**: Component organization
- 🔧 **IMPROVED**: Consistent naming
- 🔧 **IMPROVED**: Better comments

#### Accessibility
- ♿ **IMPROVED**: Better focus states
- ♿ **IMPROVED**: ARIA labels
- ♿ **IMPROVED**: Keyboard navigation
- ♿ **IMPROVED**: Screen reader support
- ♿ **IMPROVED**: Color contrast

### 📚 Documentation

- 📝 **NEW**: Comprehensive README.md
- 📝 **NEW**: Premium features documentation
- 📝 **NEW**: CSS utilities guide
- 📝 **NEW**: Component usage examples
- 📝 **NEW**: .env.example dengan komentar lengkap
- 📝 **NEW**: CHANGELOG.md (this file!)

---

## [1.0.0] - 2026-01-14 - INITIAL RELEASE

### Core Features

#### Landing Page
- ✨ Hero section dengan headline & CTA
- ✨ 3 Step section (Saring, Closing, Kelola)
- ✨ Relatable checklist interaktif
- ✨ Calculator section (efisiensi closing)
- ✨ Features grid (12 fitur)
- ✨ Transformation scenarios (5 skenario)
- ✨ Testimonial section (featured + cards)
- ✨ Comparison table
- ✨ Free tools section
- ✨ Urgency section (countdown)
- ✨ Pricing section (3 paket)
- ✨ Guarantee section
- ✨ FAQ accordion
- ✨ Final CTA
- ✨ Footer

#### Interactive Elements
- ✨ Toast notifications dengan sound
- ✨ Floating CTA button
- ✨ Scroll progress bar
- ✨ Back to top button
- ✨ WhatsApp float button

#### Admin Panel
- ✨ Dashboard dengan stats
- ✨ CRM & Leads (table + kanban)
- ✨ Lead detail page
- ✨ Content editor (visual + JSON)
- ✨ Pricing editor
- ✨ FAQ editor
- ✨ Testimonial editor
- ✨ Features editor
- ✨ WA template library
- ✨ Toast notification manager
- ✨ Analytics dashboard
- ✨ Media library
- ✨ Global settings
- ✨ SEO settings
- ✨ Contact settings

#### State Management
- ✨ Zustand stores (content, leads, UI)
- ✨ LocalStorage persistence
- ✨ Auto-save functionality
- ✨ Version history

#### Design System
- ✨ Tailwind CSS configuration
- ✨ Plus Jakarta Sans font
- ✨ Emerald & Slate color palette
- ✨ Lucide React icons
- ✨ shadcn/ui components

#### Data
- ✨ Default Indonesian content
- ✨ Sample leads data
- ✨ Default templates
- ✨ Settings defaults

---

## Semantic Versioning

Format: [MAJOR.MINOR.PATCH]

- **MAJOR**: Breaking changes
- **MINOR**: New features (backwards compatible)
- **PATCH**: Bug fixes

---

## Legend

- ✨ **NEW**: Fitur baru
- 💎 **ENHANCED**: Peningkatan fitur existing
- 🔧 **IMPROVED**: Perbaikan teknis
- ⚡ **OPTIMIZED**: Optimasi performance
- 🐛 **FIXED**: Bug fix
- ♿ **ACCESSIBILITY**: Peningkatan aksesibilitas
- 📝 **DOCS**: Dokumentasi
- 🔒 **SECURITY**: Security improvements

---

**Monefyi Planner** - Transforming project businesses in Indonesia 🇮🇩
