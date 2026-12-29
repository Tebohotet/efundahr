import { defineConfig } from 'vitepress'

// GitHub builds the live sites from main. Every other build links to the dev sites.
const live = process.env.APP_ENV === 'prod' || process.env.GITHUB_REF === 'refs/heads/main'

export default defineConfig({
  title: 'eFundaHR Developer',
  description: 'What eFundaHR is, who uses it, workflows and scenarios, and the technical reference: architecture, API, data model and setup.',
  lang: 'en',
  cleanUrls: true,
  lastUpdated: true,
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }]],
  themeConfig: {
    logo: { light: '/logo-light.svg', dark: '/logo-dark.svg' },
    siteTitle: false,
    // At most seven entries, or they do not fit on a laptop. Put more pages in a group.
    nav: [
      { text: 'Product', link: '/product/what-it-is', activeMatch: '^/product/' },
      { text: 'Overview', link: '/overview/architecture', activeMatch: '^/overview/' },
      { text: 'API', link: '/api/overview', activeMatch: '^/api/' },
      { text: 'Reference', link: '/reference/data-model', activeMatch: '^/reference/' },
      { text: 'Plug and Play', link: '/plug-and-play/new-company', activeMatch: '^/plug-and-play/' },
      {
        text: 'Project',
        activeMatch: '^/(setup|design|contributing)/',
        items: [
          { text: 'Setup', link: '/setup/run-locally', activeMatch: '^/setup/' },
          { text: 'Design', link: '/design/style', activeMatch: '^/design/' },
          { text: 'Contributing', link: '/contributing/workflow', activeMatch: '^/contributing/' },
        ],
      },
      { text: 'User Docs', link: live ? 'https://efundahr-docs.web.app' : 'https://efundahr-dev-docs.web.app' },
    ],
    sidebar: [
      {
        text: 'Product',
        items: [
          { text: 'What is eFundaHR?', link: '/product/what-it-is' },
          { text: 'Who uses it', link: '/product/users' },
          { text: 'Workflows', link: '/product/workflows' },
          { text: 'Scenarios', link: '/product/scenarios' },
        ],
      },
      {
        text: 'Overview',
        items: [
          { text: 'Architecture', link: '/overview/architecture' },
          { text: 'Payroll', link: '/overview/payroll' },
          { text: 'Jobs', link: '/overview/jobs' },
          { text: 'Tenders', link: '/overview/tenders' },
          { text: 'Payments', link: '/overview/payments' },
          { text: 'Staff transport', link: '/overview/transport' },
          { text: 'Plans and fees', link: '/overview/billing' },
          { text: 'Hours', link: '/overview/hours' },
          { text: 'Bank files', link: '/overview/bank-files' },
          { text: 'EMP201', link: '/overview/emp201' },
          { text: 'Chat', link: '/overview/chat' },
          { text: 'Shared code', link: '/overview/shared-code' },
          { text: 'Environments', link: '/overview/environments' },
          { text: 'Security and POPIA', link: '/overview/security' },
        ],
      },
      {
        text: 'API',
        items: [
          { text: 'Overview and keys', link: '/api/overview' },
          { text: 'Employees', link: '/api/employees' },
          { text: 'Work done', link: '/api/work' },
          { text: 'Payments', link: '/api/payments' },
          { text: 'Errors', link: '/api/errors' },
          { text: 'Connecting an app', link: '/api/connecting-an-app' },
          { text: 'Partner apps', link: '/api/partner-apps' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Data model', link: '/reference/data-model' },
          { text: 'Cloud Functions', link: '/reference/functions' },
          { text: 'Statuses', link: '/reference/statuses' },
          { text: 'Logs and audit', link: '/reference/logs' },
        ],
      },
      {
        text: 'Plug and Play',
        items: [
          { text: 'What a company needs', link: '/plug-and-play/new-company' },
          { text: 'Help and chat in another app', link: '/plug-and-play/help-and-chat' },
          { text: 'Help texts and training', link: '/plug-and-play/help-and-training' },
          { text: 'Limits', link: '/plug-and-play/limits' },
        ],
      },
      { text: 'Design', items: [{ text: 'Colors, type & widgets', link: '/design/style' }] },
      {
        text: 'Project Setup',
        items: [
          { text: 'Run it locally', link: '/setup/run-locally' },
          { text: 'New Firebase project', link: '/setup/firebase-project-setup' },
          { text: 'The demo', link: '/setup/demo' },
        ],
      },
      {
        text: 'Contributing',
        items: [
          { text: 'Branch & PR workflow', link: '/contributing/workflow' },
          { text: 'Tests', link: '/contributing/tests' },
          { text: 'Status files', link: '/contributing/status-files' },
        ],
      },
    ],
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/Tebohotet/efundahr' }],
    footer: { message: 'Written for whoever works on this app next, human or bot.', copyright: 'eFundaHR' },
    outline: { level: [2, 3] },
  },
})
