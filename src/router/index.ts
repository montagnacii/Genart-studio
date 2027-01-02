import { createRouter, createWebHistory } from 'vue-router'
import { ensureProfile, useAuth } from '../composables/useAuth'
import HomeView from '../views/HomeView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAdmin?: boolean
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to) {
    if (to.hash) {
      return { el: to.hash, behavior: 'smooth' }
    }

    return { top: 0 }
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/desk',
      name: 'desk',
      component: () => import('../views/DeskView.vue'),
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('../views/AboutView.vue'),
    },
    {
      path: '/assistants',
      name: 'assistants',
      component: () => import('../views/AssistantsView.vue'),
    },
    {
      path: '/library',
      name: 'library',
      component: () => import('../views/LibraryView.vue'),
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/ProfileView.vue'),
    },
    {
      path: '/artwork/:id',
      name: 'artwork-detail',
      component: () => import('../views/ArtworkDetailView.vue'),
    },
    {
      path: '/analyze',
      name: 'analyze',
      component: () => import('../views/PromptAnalyzeView.vue'),
    },
    {
      path: '/prompts',
      name: 'prompts',
      component: () => import('../views/PromptLibraryView.vue'),
    },
    {
      path: '/lab/stroke-paint',
      name: 'stroke-paint',
      component: () => import('../views/StrokePaintView.vue'),
    },
    {
      path: '/lab/hardcover-book',
      name: 'hardcover-book',
      component: () => import('../views/HardcoverBookView.vue'),
    },
    {
      path: '/bookshelf-test',
      name: 'bookshelf-test',
      component: () => import('../views/BookshelfTestView.vue'),
    },
    {
      path: '/notes',
      name: 'notes',
      component: () => import('../views/NotebookView.vue'),
    },
    {
      path: '/admin',
      name: 'admin',
      meta: { requiresAdmin: true },
      component: () => import('../views/AdminView.vue'),
    },
    {
      path: '/admin/books',
      name: 'admin-books',
      meta: { requiresAdmin: true },
      component: () => import('../views/AdminBooksView.vue'),
    },
    {
      path: '/admin/image-convert',
      name: 'admin-image-convert',
      meta: { requiresAdmin: true },
      component: () => import('../views/AdminImageConvertView.vue'),
    },
    {
      path: '/admin/analytics',
      name: 'admin-analytics',
      meta: { requiresAdmin: true },
      component: () => import('../views/AdminAnalyticsView.vue'),
    },
    {
      path: '/admin/pixai',
      name: 'admin-pixai',
      meta: { requiresAdmin: true },
      component: () => import('../views/PixaiStudioView.vue'),
    },
    {
      path: '/admin/comfyui',
      name: 'admin-comfyui',
      meta: { requiresAdmin: true },
      component: () => import('../views/ComfyuiStudioView.vue'),
    },
    {
      path: '/admin/character-pool',
      name: 'admin-character-pool',
      meta: { requiresAdmin: true },
      component: () => import('../views/AdminCharacterPoolView.vue'),
    },
    {
      path: '/manga',
      name: 'manga-studio',
      meta: { requiresAdmin: true },
      component: () => import('../views/MangaStudioView.vue'),
    },
    {
      path: '/mobile/review',
      name: 'mobile-review',
      meta: { requiresAdmin: true },
      component: () => import('../views/MobileDailyReviewView.vue'),
    },
    {
      path: '/mobile/todos',
      name: 'mobile-todos',
      meta: { requiresAdmin: true },
      component: () => import('../views/MobileTodosView.vue'),
    },

    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('../views/NotFoundView.vue'),
    },
  ],
})

router.beforeEach(async (to) => {
  if (!to.meta.requiresAdmin) {
    void ensureProfile()
    return true
  }
  await ensureProfile()
  const { isAdmin } = useAuth()
  if (!isAdmin.value) {
    return { name: 'home' }
  }
  return true
})

router.onError((error, to) => {
  const message = error instanceof Error ? error.message : String(error)
  if (!/dynamically imported module|Loading chunk|Importing a module script failed/i.test(message)) {
    return
  }
  const dest = to?.fullPath || window.location.pathname
  window.location.assign(dest)
})

export default router
