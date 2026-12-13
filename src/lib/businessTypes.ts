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