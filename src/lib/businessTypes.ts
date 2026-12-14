// The eight launch templates. `key` is stored on the business; labels are what traders see.
export const BUSINESS_TYPES = [
  { key: 'provision_store', label: 'Provision store' },
  { key: 'barbing_salon', label: 'Barbing salon' },
  { key: 'hair_salon', label: 'Hair salon / makeup' },
  { key: 'laundry', label: 'Laundry' },
  { key: 'electrical_appliances', label: 'Electrical appliances' },
  { key: 'phone_accessories', label: 'Phone accessories' },
  { key: 'tailor', label: 'Tailor / fashion design' },
  { key: 'boutique', label: 'Boutique' },
  { key: 'other', label: 'Something else' },
] as const;

export type BusinessTypeKey = (typeof BUSINESS_TYPES)[number]['key'];
export const TYPE_ICONS: Record<string, string> = {
  provision_store: '🛒', barbing_salon: '💈', hair_salon: '💇', laundry: '🧺', electrical_appliances: '🔌',
  phone_accessories: '📱', tailor: '🧵', boutique: '👗', other: '✨',
};

const isListed = (key: string) => BUSINESS_TYPES.some((t) => t.key === key);

/** The built-in template to use. A type the trader typed themselves uses "other". */
export const templateKey = (type: string) => (isListed(type) ? type : 'other');
export const typeLabel = (type: string) => BUSINESS_TYPES.find((t) => t.key === type)?.label ?? type;
export const typeIcon = (type: string) => TYPE_ICONS[templateKey(type)];
