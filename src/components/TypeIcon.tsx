// Fine-line icons for each kind of business (replaces the emoji set).
const P: Record<string, string> = {
  provision_store: 'M3 4h2l2.2 10.2a1 1 0 001 .8h8.6a1 1 0 001-.8L19 8H6M9.5 19.5h.01M17 19.5h.01',
  barbing_salon: 'M8.2 7.8L20 18M8.2 16.2L20 6M6 8.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6 20.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  hair_salon: 'M4 8h16v5H4zM7 13v5M10 13v5M13 13v5M16 13v5',
  laundry: 'M5 3h14v18H5zM12 17a4 4 0 100-8 4 4 0 000 8zM8 6h.01M11 6h2',
  electrical_appliances: 'M13 2L5 14h6l-1 8 8-12h-6l1-8z',
  phone_accessories: 'M8 2h8a1 1 0 011 1v18a1 1 0 01-1 1H8a1 1 0 01-1-1V3a1 1 0 011-1zM11 18.5h2',
  tailor: 'M12 7a2 2 0 10-2-2M12 7v2l8 5.5a1 1 0 01-.6 1.8H4.6A1 1 0 014 14.5L12 9',
  boutique: 'M5 8h14l-1 12H6L5 8zM9 8V6a3 3 0 016 0v2',
  other: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
};

export default function TypeIcon({ type, size = 22 }: { type: string; size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={P[type] ?? P.other} />
    </svg>
  );
}
