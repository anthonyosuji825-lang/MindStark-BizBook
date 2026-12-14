import type { Business } from '../db/types';

export default function Logo({ business, size = 'size-12' }: { business: Business; size?: string }) {
  return business.logo ? (
    <img src={business.logo} alt="" className={`${size} shrink-0 rounded-2xl bg-white object-cover`} />
  ) : (
    <span aria-hidden="true" className={`${size} flex shrink-0 items-center justify-center rounded-2xl bg-[#DDF0E2] text-xl font-extrabold text-[#0F4A2C]`}>
      {business.name.charAt(0).toUpperCase()}
    </span>
  );
}
