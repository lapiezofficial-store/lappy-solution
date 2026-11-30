export interface DefaultBannerItem {
  id: string;
  title: string;
  titleHighlight: string;
  subtitle: string;
  badge: string;
  desktopImage: string;
  mobileImage: string;
  buttonText: string;
  buttonUrl: string;
  whatsappMsg: string;
  bgGradient: string;
  position: number;
  status: 'active' | 'inactive';
  targetDevice?: 'all' | 'desktop' | 'mobile';
  bannerType?: 'full_image' | 'custom_layout';
  fullBleedImage?: boolean;
}

/**
 * Encode targetDevice and bannerType cleanly into bgGradient without breaking DB schema
 */
export function encodeBannerConfig(
  gradient: string,
  targetDevice: 'all' | 'desktop' | 'mobile' = 'all',
  bannerType: 'full_image' | 'custom_layout' = 'full_image'
): string {
  const cleanGradient = (gradient || 'from-[#0A1633] via-[#0F2960] to-[#1A56DB]').split('__CONFIG__')[0].trim();
  const config = JSON.stringify({ targetDevice, bannerType });
  return `${cleanGradient}__CONFIG__${config}`;
}

/**
 * Decode targetDevice and bannerType from bgGradient
 */
export function decodeBannerConfig(rawGradient?: string, fallbackFullBleed: boolean = true) {
  if (!rawGradient) {
    return {
      bgGradient: 'from-[#0A1633] via-[#0F2960] to-[#1A56DB]',
      targetDevice: 'all' as const,
      bannerType: (fallbackFullBleed ? 'full_image' : 'custom_layout') as 'full_image' | 'custom_layout',
    };
  }

  if (rawGradient.includes('__CONFIG__')) {
    const parts = rawGradient.split('__CONFIG__');
    const gradient = parts[0]?.trim() || 'from-[#0A1633] via-[#0F2960] to-[#1A56DB]';
    try {
      const parsed = JSON.parse(parts[1]);
      return {
        bgGradient: gradient,
        targetDevice: (parsed.targetDevice || 'all') as 'all' | 'desktop' | 'mobile',
        bannerType: (parsed.bannerType || (fallbackFullBleed ? 'full_image' : 'custom_layout')) as 'full_image' | 'custom_layout',
      };
    } catch {
      return {
        bgGradient: gradient,
        targetDevice: 'all' as const,
        bannerType: (fallbackFullBleed ? 'full_image' : 'custom_layout') as 'full_image' | 'custom_layout',
      };
    }
  }

  return {
    bgGradient: rawGradient,
    targetDevice: 'all' as const,
    bannerType: (fallbackFullBleed ? 'full_image' : 'custom_layout') as 'full_image' | 'custom_layout',
  };
}

export const INITIAL_BANNERS: DefaultBannerItem[] = [
  {
    id: 'cmwq8xufr0001js08mpdgu2j8',
    title: 'Lapiez Computer Sales & Service',
    titleHighlight: '',
    subtitle: '',
    badge: '',
    desktopImage: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1795255778/lapiez/banners/o7131ibbro8oxasoyzob.jpg',
    mobileImage: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1795255778/lapiez/banners/o7131ibbro8oxasoyzob.jpg',
    buttonText: 'Shop Deals',
    buttonUrl: '/shop',
    whatsappMsg: 'Hello Lapiez, I want to inquire about: Computer Sales & Service deals',
    bgGradient: encodeBannerConfig('from-[#0A1633] via-[#0F2960] to-[#1A56DB]', 'all', 'full_image'),
    position: 1,
    status: 'active',
    targetDevice: 'all',
    bannerType: 'full_image',
    fullBleedImage: true,
  },
  {
    id: 'cmwq8yyf80000jm070js8ej1i',
    title: 'Lapiez Store Deals',
    titleHighlight: '',
    subtitle: '',
    badge: '',
    desktopImage: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1795255827/lapiez/banners/sijixkqiuq6zzqiiw7fu.jpg',
    mobileImage: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1795255827/lapiez/banners/sijixkqiuq6zzqiiw7fu.jpg',
    buttonText: 'Shop Now',
    buttonUrl: '/shop',
    whatsappMsg: 'Hello Lapiez, I want to inquire about latest offers',
    bgGradient: encodeBannerConfig('from-[#0A1633] via-[#0F2960] to-[#1A56DB]', 'all', 'full_image'),
    position: 2,
    status: 'active',
    targetDevice: 'all',
    bannerType: 'full_image',
    fullBleedImage: true,
  }
];
