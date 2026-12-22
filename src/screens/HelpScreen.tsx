import { useState, type ReactNode } from 'react';
import PageHeader from '../components/PageHeader';
import LegalSheet from '../components/LegalSheet';
import Icon from '../components/Icon';
import WhatsAppIcon from '../components/WhatsAppIcon';
import { CARD, EYEBROW, MUTED } from '../lib/ledgerStyle';
import { PRIVACY, TERMS, type LegalDoc } from '../lib/legal';
import { COMPANY, supportLink } from '../lib/support';

const FAQ: { group: string; items: { q: string; a: ReactNode }[] }[] = [
  { group: 'Selling', items: [
    { q: 'How do I record a sale?', a: 'Tap New sale, tap the items your customer is buying, then choose how they paid. Pick a customer first if they are paying later.' },
    { q: 'I made a mistake on a sale. Can I undo it?', a: 'Yes. Open Recent sales or Sales history, tap the sale and choose Cancel sale. The stock goes back and the sale stays on record as cancelled. Only owners and people with permission can cancel.' },
    { q: 'How do I share a receipt?', a: 'Open the sale and tap Send receipt on WhatsApp, or Share or save receipt picture.' },
  ] },
  { group: 'Stock and money', items: [
    { q: 'Why does my profit say Estimate?', a: 'Some items have no cost price yet, so BizBook cannot work out exactly what they cost you. Add the cost price in Items and stock and the figure becomes exact.' },
    { q: 'A customer paid some of what they owe. Where do I put it?', a: 'Open Who owes me or Customers, choose the customer and tap Record payment.' },
    { q: 'What do I do when stock is lost or damaged?', a: 'Go to Items and stock, then the Lost stock tab. Record what was lost so your stock count stays true.' },
  ] },
  { group: 'Your account', items: [
    { q: 'Does BizBook work without internet?', a: 'Yes. You need data or Wi-Fi once to sign in. After that you can keep selling offline, and your records sync when you are back online. The status tag at the top of the dashboard shows Offline when you have no connection.' },
    { q: 'How do I put BizBook on my phone like an app?', a: 'On Android, tap Install when BizBook offers it on the dashboard, or use your browser menu and choose Install app. On iPhone, open BizBook in Safari, tap the Share button, then Add to Home Screen. After that it opens from your home screen, even with no internet.' },
    { q: 'Can I unlock BizBook with my fingerprint?', a: 'Yes. Set a PIN first, then go to Profile, then Settings, and turn on Unlock with fingerprint. Your PIN always stays as the backup, so you can never be locked out. You need a fingerprint set up in your phone settings.' },
    { q: 'I forgot my PIN.', a: 'On the lock screen tap Forgot your PIN, then sign out. Sign in again with your email and password. Your records are safe.' },
    { q: 'I forgot my password.', a: 'On the sign-in page tap Forgot password and we will email you a link to choose a new one.' },
    { q: 'How do I add staff?', a: 'Open Team (from Profile on a phone, or the sidebar on a computer) and invite them. You choose what each person can see and do.' },
    { q: 'How do I run more than one business?', a: 'Open the Business tab (My businesses on a computer). You can switch between businesses or add a new one.' },
    { q: 'How do I back up my records?', a: 'Go to Profile, then Settings, then Backup, and tap Save a backup. Send the file to yourself on WhatsApp, email or Google Drive. If you lose your phone, sign in on a new one and your records come back on their own. If they ever do not, tap Load a backup and choose the file.' },
    { q: 'How do I keep a copy of my records?', a: 'Go to Profile, then Settings, then Reports and exports to save PDF or CSV copies. Owners and people allowed to see reports can do this.' },
  ] },
];

function Row({ q, a }: { q: string; a: ReactNode }) {
  return (
    <details className="group border-t border-[#E4DFCF] first:border-t-0 dark:border-[#2A3A30]">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 font-bold marker:hidden [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{q}</span>
        <span className={`transition group-open:rotate-90 ${MUTED}`}><Icon name="chevron" size={18} /></span>
      </summary>
      <p className={`px-4 pb-4 leading-relaxed ${MUTED}`}>{a}</p>
    </details>
  );
}

export default function HelpScreen({ businessName, onBack }: { businessName: string; onBack: () => void }) {
  const [doc, setDoc] = useState<LegalDoc | null>(null);
  const chat = supportLink(`Hello, I need help with ${COMPANY} (${businessName}).`);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Help and support" onBack={onBack} />

      {chat && (
        <a href={chat} target="_blank" rel="noreferrer" className={`${CARD} flex min-h-[72px] items-center gap-3.5 p-3.5 transition active:scale-[0.99]`}>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#14653A]/10 text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><WhatsAppIcon /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">Chat with support</span>
            <span className={`block text-[13px] ${MUTED}`}>Message us on WhatsApp</span>
          </span>
          <span className={MUTED}><Icon name="chevron" size={20} /></span>
        </a>
      )}

      {FAQ.map((g) => (
        <section key={g.group} className="flex flex-col gap-2.5">
          <h2 className={EYEBROW}>{g.group}</h2>
          <div className={`${CARD} overflow-hidden`}>
            {g.items.map((i) => <Row key={i.q} {...i} />)}
          </div>
        </section>
      ))}

      <section className="flex flex-col gap-2.5">
        <h2 className={EYEBROW}>About</h2>
        <div className={`${CARD} overflow-hidden`}>
          {([['Terms of use', TERMS], ['Privacy policy', PRIVACY]] as [string, LegalDoc][]).map(([label, d]) => (
            <button key={label} type="button" onClick={() => setDoc(d)}
              className="flex min-h-14 w-full items-center gap-3 border-t border-[#E4DFCF] px-4 text-left font-bold transition first:border-t-0 active:bg-[#F6F3EA] dark:border-[#2A3A30] dark:active:bg-[#1D2A22]">
              <span className="min-w-0 flex-1">{label}</span>
              <span className={MUTED}><Icon name="chevron" size={18} /></span>
            </button>
          ))}
        </div>
        <p className={`text-center text-[13px] ${MUTED}`}>{COMPANY} keeps your books on your device and syncs them when you are online.</p>
      </section>

      {doc && <LegalSheet doc={doc} onClose={() => setDoc(null)} />}
    </main>
  );
}
