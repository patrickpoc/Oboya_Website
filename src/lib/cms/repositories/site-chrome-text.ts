import type { LocalizedString } from "@/lib/cms/types";

/** Current public copy (mirrors messages nav.json and footer.json); a test keeps them in sync. */
export const NAV_TEXT = {
  solutions: { "en": "Solutions", "pt-BR": "Soluções", "es": "Soluciones", "zh-CN": "解决方案" },
  about: { "en": "About", "pt-BR": "Sobre", "es": "Nosotros", "zh-CN": "关于我们" },
  caseStudies: { "en": "Case Studies", "pt-BR": "Cases", "es": "Casos de éxito", "zh-CN": "案例研究" },
  blog: { "en": "Blog", "pt-BR": "Blog", "es": "Blog", "zh-CN": "博客" },
  faqs: { "en": "FAQ", "pt-BR": "FAQ", "es": "FAQ", "zh-CN": "常见问题" },
  shop: { "en": "Shop", "pt-BR": "Loja", "es": "Tienda", "zh-CN": "商店" },
  home: { "en": "Home", "pt-BR": "Início", "es": "Inicio", "zh-CN": "首页" },
  aboutUs: { "en": "About Us", "pt-BR": "Sobre Nós", "es": "Sobre Nosotros", "zh-CN": "关于我们" },
  newsroom: { "en": "Newsroom", "pt-BR": "Sala de Imprensa", "es": "Sala de Prensa", "zh-CN": "新闻中心" },
  innovationWithPurpose: { "en": "Innovation With Purpose", "pt-BR": "Inovação com Propósito", "es": "Innovación con Propósito", "zh-CN": "使命驱动的创新" },
  joinUs: { "en": "Join Us", "pt-BR": "Trabalhe Conosco", "es": "Únete a Nosotros", "zh-CN": "加入我们" },
  contactUs: { "en": "Contact Us", "pt-BR": "Fale Conosco", "es": "Contáctenos", "zh-CN": "联系我们" },
  oboyaTerra: { "en": "Oboya Terra", "pt-BR": "Oboya Terra", "es": "Oboya Terra", "zh-CN": "Oboya Terra" },
  contact: { "en": "Contact Us", "pt-BR": "Fale Conosco", "es": "Contáctenos", "zh-CN": "联系我们" },
} satisfies Record<string, LocalizedString>;

export const FOOTER_TEXT = {
  company: { "en": "Company", "pt-BR": "Empresa", "es": "Empresa", "zh-CN": "公司" },
  resources: { "en": "Resources", "pt-BR": "Recursos", "es": "Recursos", "zh-CN": "资源" },
  shopSection: { "en": "Shop", "pt-BR": "Loja", "es": "Tienda", "zh-CN": "商店" },
  aboutUs: { "en": "About Us", "pt-BR": "Sobre Nós", "es": "Sobre Nosotros", "zh-CN": "关于我们" },
  caseStudies: { "en": "Case Studies", "pt-BR": "Cases", "es": "Casos de éxito", "zh-CN": "案例研究" },
  workWithUs: { "en": "Work with us", "pt-BR": "Trabalhe conosco", "es": "Trabaja con nosotros", "zh-CN": "加入我们" },
  contact: { "en": "Contact", "pt-BR": "Contato", "es": "Contacto", "zh-CN": "联系" },
  blog: { "en": "Blog", "pt-BR": "Blog", "es": "Blog", "zh-CN": "博客" },
  faqs: { "en": "FAQs", "pt-BR": "Perguntas frequentes", "es": "Preguntas frecuentes", "zh-CN": "常见问题" },
  shop: { "en": "Shop", "pt-BR": "Loja", "es": "Tienda", "zh-CN": "商店" },
  askForQuotation: { "en": "Ask for Quotation", "pt-BR": "Solicitar cotação", "es": "Solicitar cotización", "zh-CN": "申请报价" },
  privacy: { "en": "Privacy Policy", "pt-BR": "Política de Privacidade", "es": "Política de Privacidad", "zh-CN": "隐私政策" },
  terms: { "en": "Terms of Use", "pt-BR": "Termos de Uso", "es": "Términos de Uso", "zh-CN": "使用条款" },
  cookieSettings: { "en": "Cookie settings", "pt-BR": "Configurações de cookies", "es": "Configuración de cookies", "zh-CN": "Cookie 设置" },
  rights: { "en": "All rights reserved.", "pt-BR": "Todos os direitos reservados.", "es": "Todos los derechos reservados.", "zh-CN": "版权所有。" },
  adminLogin: { "en": "Admin login", "pt-BR": "Login admin", "es": "Acceso admin", "zh-CN": "管理员登录" },
} satisfies Record<string, LocalizedString>;

