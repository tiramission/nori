import { defineConfig } from 'vitepress'
import type { DefaultTheme } from 'vitepress/theme'

const base = '/myterm-nsh/'
const siteUrl = 'https://tiramission.github.io/myterm-nsh/'
const repoUrl = 'https://github.com/tiramission/myterm-nsh'
const releaseUrl = `${repoUrl}/releases/tag/v0.1.0`

const sharedSidebarLinks = (lang: 'en' | 'zh'): DefaultTheme.SidebarItem[] => {
  const p = lang === 'zh' ? '/zh/guide/' : '/guide/'
  return [
    {
      text: lang === 'zh' ? '开始使用' : 'Getting Started',
      items: [
        { text: lang === 'zh' ? '快速开始' : 'Quick Start', link: `${p}getting-started.html` },
        { text: lang === 'zh' ? '安装与卸载' : 'Installation & Uninstall', link: `${p}installation.html` },
      ],
    },
    {
      text: lang === 'zh' ? '使用指南' : 'User Guide',
      items: [
        { text: lang === 'zh' ? 'Shell 与提示符集成' : 'Shell Integration', link: `${p}shell-integration.html` },
        { text: lang === 'zh' ? '功能指南' : 'Features Guide', link: `${p}features.html` },
        { text: lang === 'zh' ? '快捷键' : 'Keyboard Shortcuts', link: `${p}keybindings.html` },
        { text: lang === 'zh' ? '配置文件参考' : 'Configuration Reference', link: `${p}configuration.html` },
        { text: lang === 'zh' ? '自更新与隐私' : 'Self-Update & Privacy', link: `${p}updates-privacy.html` },
        { text: lang === 'zh' ? '常见问题 FAQ' : 'FAQ', link: `${p}faq.html` },
      ],
    },
    {
      text: lang === 'zh' ? '参与与开发' : 'Development',
      items: [
        { text: lang === 'zh' ? '开发与贡献' : 'Development & Contributing', link: `${p}development.html` },
        { text: lang === 'zh' ? '路线图' : 'Roadmap', link: `${p}roadmap.html` },
      ],
    },
  ]
}

const enNav: DefaultTheme.NavItem[] = [
  { text: 'Docs', link: '/guide/getting-started.html', activeMatch: '^/guide/' },
  { text: 'Download', link: releaseUrl },
  { text: 'Changelog', link: `${repoUrl}/blob/main/CHANGELOG.md` },
  { text: 'v0.1.0', link: releaseUrl },
]

const zhNav: DefaultTheme.NavItem[] = [
  { text: '文档', link: '/zh/guide/getting-started.html', activeMatch: '^/zh/guide/' },
  { text: '下载', link: releaseUrl },
  { text: '更新日志', link: `${repoUrl}/blob/main/CHANGELOG.md` },
  { text: 'v0.1.0', link: releaseUrl },
]

export default defineConfig({
  base,
  title: 'Nori',
  titleTemplate: ':title | Nori',
  description: 'Nori — a fast, native Windows terminal built with NSH (Win32 + Direct2D/DirectWrite), TSX, and Rust.',
  cleanUrls: false,
  lastUpdated: false,
  ignoreDeadLinks: false,

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#0B1020' }],
    ['meta', { property: 'og:site_name', content: 'Nori Terminal' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:image', content: `${siteUrl}og-image.png` }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:image', content: `${siteUrl}og-image.png` }],
  ],

  transformHead({ pageData }) {
    const isZh = pageData.relativePath.startsWith('zh/')
    const canonical = `${siteUrl}${pageData.relativePath === 'index.md' ? '' : isZh && pageData.relativePath === 'zh/index.md' ? 'zh/' : pageData.relativePath.replace(/\.md$/, '.html')}`
    const title = `${pageData.title ? `${pageData.title} | ` : ''}Nori`
    const desc = pageData.description || (isZh
      ? 'Nori 是全新的 Windows 原生终端模拟器：NSH 0.12 原生 Win32 + Direct2D/DirectWrite 渲染，TSX 壳层 + Rust ConPTY 核心，支持便携模式、分屏标签、签名校验自更新。'
      : 'Nori is a new native Windows terminal emulator: NSH 0.12 native Win32 + Direct2D/DirectWrite rendering, TSX shell UI, Rust ConPTY core, portable mode, splits & tabs, signed self-update.')
    return [
      ['link', { rel: 'canonical', href: canonical }],
      ['meta', { property: 'og:url', content: canonical }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: desc }],
      ['meta', { name: 'description', content: desc }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: desc }],
    ]
  },

  locales: {
    root: {
      label: 'English',
      lang: 'en-US',
      title: 'Nori',
      titleTemplate: ':title | Nori',
      description: 'A native, fast, open-source Windows terminal built on NSH, TSX and Rust.',
      themeConfig: {
        nav: enNav,
        sidebar: { '/guide/': sharedSidebarLinks('en') },
        siteTitle: 'Nori',
        logo: { src: '/logo.svg', alt: 'Nori logo' },
        search: { provider: 'local' },
        socialLinks: [{ icon: 'github', link: repoUrl }],
        footer: {
          message: 'MIT License · Zero telemetry · Built with NSH 0.12.0, Rust & TypeScript',
          copyright: 'Copyright © 2026 Nori contributors',
        },
        docFooter: { prev: 'Previous', next: 'Next' },
        outline: { label: 'On this page' },
        returnToTopLabel: 'Return to top',
        sidebarMenuLabel: 'Menu',
        darkModeSwitchLabel: 'Appearance',
        langMenuLabel: 'Language',
      },
    },
    zh: {
      label: '简体中文',
      lang: 'zh-CN',
      link: '/zh/',
      title: 'Nori 终端',
      titleTemplate: ':title | Nori 终端',
      description: 'Nori — 基于 NSH 原生 Win32 + Direct2D、TSX 与 Rust 构建的全新开源 Windows 终端。',
      themeConfig: {
        nav: zhNav,
        sidebar: { '/zh/guide/': sharedSidebarLinks('zh') },
        siteTitle: 'Nori 终端',
        logo: { src: '/logo.svg', alt: 'Nori 标志' },
        search: { provider: 'local' },
        socialLinks: [{ icon: 'github', link: repoUrl }],
        footer: {
          message: 'MIT 开源许可 · 零遥测 · 基于 NSH 0.12.0、Rust 与 TypeScript 构建',
          copyright: 'Copyright © 2026 Nori 贡献者',
        },
        docFooter: { prev: '上一页', next: '下一页' },
        outline: { label: '本页目录' },
        returnToTopLabel: '回到顶部',
        sidebarMenuLabel: '菜单',
        darkModeSwitchLabel: '外观',
        langMenuLabel: '语言',
      },
    },
  },

  themeConfig: {
    externalLinkIcon: false,
  },
})
