// Unified client & server category + subcategory product matcher

export interface MatchableProduct {
  name?: string | null;
  category?: string | null;
  subcategory?: string | null;
  subCategory?: string | null;
  specs?: string | null;
  description?: string | null;
  brand?: string | null;
}

const SUBCATEGORY_KEYWORDS: Record<string, string[]> = {
  // Computer & Laptops
  'computers': ['\\bdesktop\\b', 'all-in-one', 'all in one', 'power supply', '\\bsmps\\b', '\\bcmos\\b', 'motherboard', 'core-i'],
  'custom desktop pc': ['\\bsmps\\b', 'power supply', 'motherboard', 'processor', 'core-i', 'cooler', 'heatsink', 'gaming pc', 'cabinet', 'h110', 'h81', 'h61', '\\bcmos\\b'],
  'custom desktop pc rigs': ['\\bsmps\\b', 'motherboard', 'processor', 'core-i', 'cooler', 'heatsink', 'gaming pc', 'cabinet', 'h110', 'h81', 'h61'],
  'laptops': ['\\blaptop\\b', '\\bnotebook\\b', 'macbook', 'thinkpad', 'latitude', 'elitebook', 'pavilion', 'ideapad', '250r'],
  'computer & laptop': ['\\blaptop\\b', '\\bnotebook\\b', '\\bdesktop\\b', '\\bpc\\b'],
  'desktop & laptops': ['\\blaptop\\b', '\\bnotebook\\b', '\\bdesktop\\b', '\\bpc\\b'],
  'refurbished laptops': ['refurbished', 'pre-owned', 'renewed', 'latitude', 'thinkpad', 'elitebook'],
  'certified refurbished laptops': ['refurbished', 'pre-owned', 'renewed', 'latitude', 'thinkpad', 'elitebook'],
  'refurbished desktop pcs': ['refurbished desktop', 'renewed pc', 'desktop rig'],
  'refurbished hd monitors': ['refurbished monitor', 'used monitor', 'hd monitor'],

  // Computer Peripherals
  'mouse': ['\\bmouse\\b', 'trackball'],
  'keyboards': ['keyboard', 'keypad'],
  'mouse & keyboard': ['keyboard', '\\bmouse\\b', 'keypad'],
  'speakers & soundbars': ['speaker', 'soundbar', 'sound bar', 'soundbox', 'sound box', 'home theatre', 'woofer', 'subwoofer'],
  'speakers': ['speaker', 'soundbar', 'sound bar', 'soundbox'],
  'monitors': ['monitor', 'curved led', 'ips monitor', '\\be2225hm\\b', '\\bp204v\\b', '\\bek220q\\b', 'mon-0068'],
  'monitors & displays': ['monitor', 'display', 'curved monitor', 'led monitor', 'ips monitor', '\\bips\\b', '100hz', 'e2225hm', 'p204v', 'ek220q', 'mon-0068'],
  'ups': ['\\bups\\b', 'static converter', 'inverter', 'ft-2564', '2569'],
  'computer case': ['cabinet', 'computer case', 'chassis', 'tower'],
  'smps': ['\\bsmps\\b', 'power supply', 'ps-0005'],
  'processor': ['processor', 'core-i3', 'core-i5', 'core-i7', 'core i3', 'core i5', 'core i7', '\\bryzen\\b', '\\bintel core\\b'],
  'cooling fan': ['cooling fan', 'cpu cooler', 'cpu fan', 'heatsink', 'thermal grease', 'thermal paste', 'cpf-0003'],
  'accessories': ['webcam', 'e-cam', 'ft-2251', 'biometric', 'fingerprint', 'scanner', '\\bhub\\b', 'extender', 'dongle', 'switch', 'motherboard', 'ram', 'ddr3', 'ddr4', 'pen drive', 'earphone', 'neckband', 'converter', 'adapter', 'cable', 'cooling pad', 'laptop stand'],
  'computer peripherals': ['webcam', 'biometric', 'fingerprint', '\\bups\\b', 'switch', 'dongle', 'motherboard', 'processor', 'cooler', '\\bfan\\b', '\\bram\\b', 'scanner', 'pen drive'],

  // Cable & Connector
  'cables': ['\\bcable\\b', 'power cord', 'patch cord', 'hdmi cable', 'printer cable', 'power cable', 'display cable', 'nc-0020', 'nc-0067', 'nc-0087', 'lpc5m'],
  'connectors': ['connector', 'converter', '\\botg\\b', '\\bhub\\b', 'docking', 'extender', 'splitter', 'dongle', 'ethernet switch', 'sound card', 'usb 3\\.0 to sata', 'gigabit lan', 'nc-003', 'nc-004', 'nc-005', 'nc-007', 'nc-008', 'ft-0844', 'usc01', 'lc-801', 'ct-uh'],
  'cable & connector (hdmi/vga/power)': ['\\bcable\\b', 'connector', '\\bhdmi\\b', '\\bvga\\b', 'power cord', 'patch cord', 'extender', 'splitter', 'converter', '\\bhub\\b', 'usb wi-fi', 'wi-fi dongle', 'bluetooth dongle', 'ft-0844'],
  'cables-connectors': ['\\bcable\\b', 'connector', '\\bhdmi\\b', '\\bvga\\b', 'extender', 'converter', '\\bhub\\b'],

  // Laptop Parts & Spares
  'laptop battery': ['\\bbattery\\b', '\\bbatt\\b', '\\bmah\\b', '\\bcmos\\b', 'ht03xl', 'hs04', 'jc04', '8460p'],
  'laptop adaptor': ['adaptor', 'adapter', 'charger', 'power supply', 'ac adapter', '\\b65w\\b', '\\b45w\\b', '\\b90w\\b', 'power cable'],
  'laptop body': ['\\bbody\\b', 'casing', '\\bbase\\b', 'top cover', 'palmrest', 'back panel', 'bezel', 'hinge assembly'],
  'laptop screen cable': ['screen cable', 'display cable', 'lvds', '\\bedp\\b', 'flex cable', 'lcd display cable'],
  'laptop keyboards': ['keyboard', 'keypad'],
  'laptop screen': ['laptop screen', 'aptop screen', 'led screen', 'lcd screen', 'led panel', 'lcd panel', 'paper led', 'paper ips', 'slim led', 'normal led'],
  'laptop parts': ['laptop stand', 'cooling pad', 'power cable', 'dc jack', 'dc jac', 'cooling fan', 'cpu fan', 'display cable', 'screen cable', 'hinge', 'screw', 'power switch', 'speaker', 'motherboard', 'spare part', 'cmos', '\\bram\\b'],
  'laptop motherboard': ['motherboard', 'mainboard', 'logic board'],
  'laptop dc jac': ['dc jack', 'dc jac', 'charging port', 'power jack'],
  'laptop fan': ['cooling fan', 'cpu fan', '\\bfan\\b', 'heatsink', 'cooling pad'],
  'laptop ic': ['\\bic\\b', 'chipset', 'mosfet', 'regulator'],
  'laptop ram': ['\\bram\\b', '\\bddr3\\b', '\\bddr4\\b', '\\bddr5\\b', 'sodimm', 'memory module'],
  'laptop hing': ['hinge', 'hinges', '\\bhing\\b'],
  'laptop screws': ['screw', 'screws'],
  'laptop power switch': ['power switch', 'power button', 'on/off board'],
  'laptop speaker': ['speaker', 'speakers', 'audio module'],

  // Printers
  'inktank printers': ['inktank', 'ink tank', 'smart tank', 'dcp-t', 'dcp t', 'ecotank', 'inkjet printer'],
  'laser printers': ['laserjet', 'laser printer', 'lbp6030', 'm126a', 'p1108', '303dw'],
  'scanner': ['scanner', 'multi-function', 'multifunction', 'print scan copy', 'mfp'],
  'label printer': ['label printer', 'barcode printer', 'tsc', 'thermal label'],
  'dot matrix printer': ['dot matrix', 'lq-', 'lx-'],
  'thermal printer': ['thermal printer', 'pos printer', 'receipt printer', 'billing printer', 'thermal'],
  'printers (inktank & laser)': ['printer', 'inktank', 'ink tank', 'laserjet', 'ecotank', 'all-in-one', 'multifunction', 'multi-function', 'pixma', 'deskjet'],
  'printer spare parts & rollers': ['roller', 'pick up roller', 'teflon', 'fuser', 'printhead', 'print head', '\\bgear\\b', 'carriage', 'encoder', 'maintenance box'],

  // CCTV & Security
  'hd camera': ['bullet camera', 'dome camera', 'cp-urc', '\\bdvr\\b', 'cp-uvr', 'hd camera', 'night vision'],
  'ip camera': ['ip dome', 'ip bullet', 'ip camera', 'cp-unc', '\\bnvr\\b', 'cp-unr', 'cat6', 'rj45', 'poe'],
  'wi-fi camera': ['wi-fi', 'wifi camera', 'home camera', 'e41q', 'e31q', 'e28q', '\\bptz\\b', 'solar', '4g camera'],
  'cctv cameras (dome/bullet/wi-fi)': ['camera', '\\bdome\\b', '\\bbullet\\b', '\\bptz\\b', '\\bdvr\\b', '\\bnvr\\b', 'wi-fi camera'],
  'biometric attendance & scanners': ['biometric', 'fingerprint', 'scanner', 'attendance', 'mantra', 'morpho', 'mfs110', 'rd service'],

  // Storage & Memory
  'ssd & hard disk': ['\\bssd\\b', 'hard disk', 'hard drive', '\\bhdd\\b', '\\bsata\\b', '\\bnvme\\b', 'm\\.2'],
  'pendrive & sd card': ['pen drive', 'pendrive', 'flash drive', '\\bsd card\\b', 'microsd', 'micro sd', 'memory card', '\\botg\\b', 'wi-fi dongle', 'wifi dongle', 'ctd300'],

  // Software & Electronics
  'antivirus (quick heal / total security)': ['antivirus', 'quick heal', 'total security', 'internet security', 'kaspersky', '\\bk7\\b', 'license'],
  'electronics & gadgets': ['electronic', 'gadget', 'led', 'display', 'speaker', '\\bhub\\b', 'converter'],

  // Toner & Ink
  'ink': ['\\bink\\b', 'gt52', 'gt-52', 'gt53', 'btd', 'bt5000', 'gi-790', '\\b003\\b', '\\b001\\b', '\\b057\\b'],
  'toner cartridge': ['toner cartridge', 'laser toner', 'cartridge', '88a', '12a', '78a', '337a', '925', '152a', '110a', '137a', '166a', 'tn-b021'],
  'toner cartridges': ['toner', 'cartridge'],
  'toner power': ['toner', 'powder', 'power', 'cartridge', 'drum'],
  'toner powder': ['toner', 'powder', 'drum'],
  'toner & ink bottles': ['toner bottle', 'ink bottle', 'ink bottel', '\\b003\\b', '\\b001\\b', '\\b057\\b', '\\bt673\\b', 'gt-52', 'gt53', '\\b664\\b', 'gi-790', 'btd', 'bt5000', 'refill'],
  'ink bottles & refills': ['\\bink\\b', 'bottle', 'bottel', 'refill', '\\b003\\b', 'gt-52', 'gt53', '\\b664\\b'],
  'opc drum & doctor blade': ['\\bdrum\\b', 'blade', '\\bopc\\b', 'wiper blade', 'doctor blade'],
  'paper & sticker sheets': ['paper', 'sticker', 'glossy', 'photo paper', 'thermal paper', 'sublimation'],

  // Legacy slugs
  'screens-displays': ['screen', 'display', 'panel', '\\bled\\b', '\\blcd\\b'],
  'audio-modules': ['speaker', 'audio', 'sound', 'woofer'],
};

const SUBCATEGORY_MATCH_GROUPS: Record<string, string[][]> = {
  'hp keyboard': [['\\bhp\\b'], ['keyboard', 'keypad']],
  'dell keyboard': [['\\bdell\\b'], ['keyboard', 'keypad']],
  'lenovo keyboard': [['\\blenovo\\b'], ['keyboard', 'keypad']],
  'acer keyboard': [['\\bacer\\b'], ['keyboard', 'keypad']],
  'dell adapter': [['\\bdell\\b'], ['adapter', 'adaptor', 'charger']],
  'hp adapter': [['\\bhp\\b'], ['adapter', 'adaptor', 'charger']],
  'acer adapter': [['\\bacer\\b'], ['adapter', 'adaptor', 'charger']],
  'dell laptop battery': [['\\bdell\\b'], ['\\bbattery\\b', '\\bbatt\\b']],
  'hp laptop battery': [['\\bhp\\b'], ['\\bbattery\\b', '\\bbatt\\b']],
  'lenovo & acer battery': [['\\blenovo\\b', '\\bacer\\b'], ['\\bbattery\\b', '\\bbatt\\b']],
};

const GENERIC_SUBCATEGORY_WORDS = new Set([
  'and', 'for', 'with', 'the', 'all',
  'laptop', 'laptops', 'computer', 'computers', 'printer', 'printers',
  'cctv', 'electronic', 'electronics', 'part', 'parts', 'spare', 'spares',
  'accessory', 'accessories', 'product', 'products', 'device', 'devices',
]);

function normalizeSubName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function matchesTerm(text: string, term: string): boolean {
  if (!term) return false;
  if (term.includes('\\b') || term.includes('.*') || term.includes('\\.')) {
    try {
      return new RegExp(term, 'i').test(text);
    } catch {
      return text.includes(term.replace(/\\b/g, ''));
    }
  }
  return text.includes(term);
}

export function isProductInCategory(p: MatchableProduct, targetCategory: string): boolean {
  if (!targetCategory || targetCategory === 'All' || targetCategory === 'All Products') return true;
  const target = targetCategory.trim().toLowerCase();
  const pCat = (p.category || '').trim().toLowerCase();
  if (!pCat) return false;

  if (pCat === target) return true;

  const targetBase = target.replace(/s\b/g, '').replace(/&/g, 'and').replace(/\s+/g, ' ').trim();
  const pCatBase = pCat.replace(/s\b/g, '').replace(/&/g, 'and').replace(/\s+/g, ' ').trim();
  if (targetBase === pCatBase) return true;

  if (target.includes('periph') && pCat.includes('periph')) return true;
  if ((target.includes('cctv') || target.includes('secur')) && (pCat.includes('cctv') || pCat.includes('secur'))) return true;
  if (target.includes('toner') && pCat.includes('toner')) return true;
  if (target.includes('printer') && pCat.includes('printer')) return true;
  if ((target.includes('storage') || target.includes('memory')) && (pCat.includes('storage') || pCat.includes('memory'))) return true;
  if (target.includes('electronic') && pCat.includes('electronic')) return true;
  if ((target.includes('cable') || target.includes('connector')) && (pCat.includes('cable') || pCat.includes('connector'))) return true;

  if (target.includes('part') || target.includes('spare')) {
    return pCat.includes('part') || pCat.includes('spare') || pCat.includes('adaptor') || pCat.includes('battery');
  }
  if (target.includes('laptop') && !target.includes('part') && !target.includes('spare')) {
    return (pCat.includes('laptop') || pCat.includes('computer')) && !pCat.includes('peripheral') && !pCat.includes('part');
  }

  return false;
}

export function isProductInSubcategory(p: MatchableProduct, subcategoryName: string): boolean {
  if (!subcategoryName || subcategoryName === 'All') return true;
  const subLower = normalizeSubName(subcategoryName);
  if (!subLower) return true;

  // 1. Direct match on explicit product subcategory when set
  const pSub = normalizeSubName(p.subcategory || p.subCategory || '');
  const pCat = normalizeSubName(p.category || '');
  if (pSub && pSub !== pCat) {
    return pSub === subLower || pSub.includes(subLower) || subLower.includes(pSub);
  }

  const pText = `${p.name || ''} ${p.specs || ''} ${p.description || ''} ${p.brand || ''}`.toLowerCase();

  // 2. Multi-group rules
  const requiredGroups = SUBCATEGORY_MATCH_GROUPS[subLower];
  if (requiredGroups && requiredGroups.length > 0) {
    return requiredGroups.every((group) => group.some((term) => matchesTerm(pText, term)));
  }

  // 3. Keyword dictionary lookup
  const keywords = SUBCATEGORY_KEYWORDS[subLower];
  if (keywords && keywords.length > 0) {
    return keywords.some((kw) => matchesTerm(pText, kw));
  }

  // 4. Fallback word matching for custom admin-created subcategories
  const rawWords = subLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !['and', 'for', 'with', 'the', 'all'].includes(w));

  const specificWords = rawWords.filter((w) => !GENERIC_SUBCATEGORY_WORDS.has(w));
  const targetWords = specificWords.length > 0 ? specificWords : rawWords;

  if (targetWords.length > 0) {
    return targetWords.every((w) => matchesTerm(pText, `\\b${w}`));
  }

  return false;
}

/**
 * Given a product and candidate subcategory names for its category, returns the best matching subcategory name.
 */
export function inferBestSubcategory(
  product: MatchableProduct,
  candidateSubcategories: string[]
): string | null {
  if (!candidateSubcategories || candidateSubcategories.length === 0) return null;
  for (const subName of candidateSubcategories) {
    if (isProductInSubcategory(product, subName)) {
      return subName.trim().replace(/\s+/g, ' ');
    }
  }
  return null;
}
