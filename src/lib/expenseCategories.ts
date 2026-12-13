// Starter expense buttons per business type. The owner can also type their own.
const COMMON = [
  'Transport', 'Rent', 'Electricity / fuel', 'Staff pay', 'Data / airtime', 'Levies', 'Repairs',
];

const BY_TYPE: Record<string, string[]> = {
  provision_store: [
    'Transport', 'Levies / market dues', 'Rent', 'Electricity / fuel', 'Staff pay', 'Data / airtime', 'Repairs',
  ],
  barbing_salon: [
    'Supplies (blades, powder)', 'Electricity / fuel', 'Rent', 'Staff pay', 'Data / airtime', 'Levies', 'Repairs',
  ],
  hair_salon: [
    'Hair products', 'Electricity / fuel', 'Rent', 'Staff pay', 'Data / airtime', 'Levies', 'Repairs',
  ],
  laundry: [
    'Detergent', 'Fuel / generator', 'Electricity', 'Rent', 'Staff pay', 'Water', 'Repairs',
  ],
  electrical_appliances: [
    'Transport / delivery', 'Rent', 'Electricity / fuel', 'Staff pay', 'Levies', 'Data / airtime', 'Repairs',
  ],
  phone_accessories: [
    'Transport', 'Rent', 'Electricity / fuel', 'Staff pay', 'Data / airtime', 'Levies', 'Repairs',
  ],
  tailor: [
    'Thread and materials', 'Electricity / fuel', 'Rent', 'Staff pay', 'Machine repair', 'Levies', 'Data / airtime',
  ],
  boutique: [
    'Transport', 'Rent', 'Electricity / fuel', 'Staff pay', 'Packaging', 'Levies', 'Data / airtime',
  ],
};

export function expenseCategoriesFor(businessType: string): string[] {
  return [...(BY_TYPE[businessType] ?? COMMON)];
}