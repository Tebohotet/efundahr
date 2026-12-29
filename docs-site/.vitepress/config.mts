import { defineConfig } from 'vitepress'

// GitHub builds the live sites from main. Every other build links to the dev sites.
const live = process.env.APP_ENV === 'prod' || process.env.GITHUB_REF === 'refs/heads/main'

export default defineConfig({
  title: 'eFundaHR Docs',
  description: 'How to use eFundaHR: people, papers, bank details, pay runs, payslips and access.',
  lang: 'en',
  cleanUrls: true,
  lastUpdated: true,
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }]],
  themeConfig: {
    logo: { light: '/logo-light.svg', dark: '/logo-dark.svg' },
    siteTitle: false,
    // At most seven entries, or they do not fit on a laptop. Put more pages in a group.
    nav: [
      { text: 'Start', link: '/getting-started/signing-in', activeMatch: '^/getting-started/' },
      {
        text: 'HR',
        activeMatch: '^/(people|jobs|payroll|transport)/',
        items: [
          { text: 'People', link: '/people/adding-people', activeMatch: '^/people/' },
          { text: 'Jobs', link: '/jobs/applying', activeMatch: '^/jobs/' },
          { text: 'Payroll', link: '/payroll/pay-runs', activeMatch: '^/payroll/' },
          { text: 'Transport', link: '/transport/planning', activeMatch: '^/transport/' },
        ],
      },
      {
        text: 'Tenders & Payments',
        activeMatch: '^/(tenders|payments)/',
        items: [
          { text: 'Tenders', link: '/tenders/bidding', activeMatch: '^/tenders/' },
          { text: 'Payments', link: '/payments/paying', activeMatch: '^/payments/' },
        ],
      },
      { text: 'Help & Chat', link: '/chat/help-panel', activeMatch: '^/chat/' },
      {
        text: 'Admin',
        activeMatch: '^/(admin|security)/',
        items: [
          { text: 'Access and settings', link: '/admin/access-and-roles', activeMatch: '^/admin/' },
          { text: 'Security & Activity Log', link: '/security/activity-log', activeMatch: '^/security/' },
        ],
      },
      { text: 'Developer Docs', link: live ? 'https://efundahr-developer.web.app' : 'https://efundahr-dev-developer.web.app' },
    ],
    sidebar: [
      {
        text: 'Getting Started',
        items: [
          { text: 'Signing in', link: '/getting-started/signing-in' },
          { text: 'Finding your way', link: '/getting-started/finding-your-way' },
          { text: 'The demo', link: '/getting-started/demo' },
          { text: 'Starting with your business', link: '/getting-started/your-business' },
          { text: 'My record (employees)', link: '/getting-started/my-record' },
          { text: 'My hours (employees)', link: '/getting-started/my-hours' },
        ],
      },
      {
        text: 'People',
        items: [
          { text: 'Adding people', link: '/people/adding-people' },
          { text: 'Statuses: draft to left', link: '/people/statuses' },
          { text: 'Papers', link: '/people/papers' },
          { text: 'Bank details', link: '/people/bank-details' },
          { text: 'ID and tax numbers', link: '/people/id-and-tax-numbers' },
        ],
      },
      {
        text: 'Jobs',
        items: [
          { text: 'Applying for a job', link: '/jobs/applying' },
          { text: 'Finding somebody', link: '/jobs/hiring' },
        ],
      },
      {
        text: 'Tenders',
        items: [
          { text: 'Bidding for a tender', link: '/tenders/bidding' },
          { text: 'Asking suppliers for a price', link: '/tenders/asking' },
          { text: 'Quick quotes', link: '/tenders/quick-quotes' },
        ],
      },
      {
        text: 'Payments',
        items: [
          { text: 'Paying suppliers and refunds', link: '/payments/paying' },
          { text: 'Contracts and finished work', link: '/payments/contracts' },
          { text: 'Suppliers and bank details', link: '/payments/suppliers' },
          { text: 'Getting paid as a supplier', link: '/payments/for-suppliers' },
          { text: 'Getting money from a business', link: '/payments/getting-money' },
        ],
      },
      {
        text: 'Payroll',
        items: [
          { text: 'Pay details', link: '/payroll/pay-details' },
          { text: 'Hours and shifts', link: '/payroll/hours' },
          { text: 'Pay runs', link: '/payroll/pay-runs' },
          { text: 'Payslips and the tax year', link: '/payroll/payslips' },
          { text: 'Bank file', link: '/payroll/bank-file' },
          { text: 'Declaring to SARS (EMP201)', link: '/payroll/emp201' },
        ],
      },
      {
        text: 'Transport',
        items: [
          { text: 'Taking your people to work', link: '/transport/planning' },
          { text: 'Drivers and vehicles', link: '/transport/drivers-and-vehicles' },
          { text: 'For drivers', link: '/transport/for-drivers' },
        ],
      },
      {
        text: 'Help & Chat',
        items: [
          { text: 'Help on every page', link: '/chat/help-panel' },
          { text: 'Chat', link: '/chat/messages' },
          { text: 'Getting help', link: '/chat/getting-help' },
          { text: 'For administrators', link: '/chat/for-administrators' },
        ],
      },
      {
        text: 'For Administrators',
        items: [
          { text: 'Access and roles', link: '/admin/access-and-roles' },
          { text: 'Company details', link: '/admin/company-details' },
          { text: 'Plan and invoices', link: '/admin/plan' },
          { text: 'Connected apps', link: '/admin/connected-apps' },
          { text: 'Training your people', link: '/admin/training' },
          { text: 'What eFundaHR does not do', link: '/admin/limits' },
        ],
      },
      {
        text: 'Security & Activity Log',
        items: [{ text: 'The activity log', link: '/security/activity-log' }],
      },
    ],
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/Tebohotet/efundahr' }],
    footer: { message: 'This guide only covers what works in the app today.', copyright: 'eFundaHR' },
    outline: { level: [2, 3] },
  },
})
