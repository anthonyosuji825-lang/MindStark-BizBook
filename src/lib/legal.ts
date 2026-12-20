import { COMPANY, LEGAL_UPDATED } from './support';

export type LegalDoc = { title: string; intro: string; sections: { h: string; p: string[] }[] };

export const TERMS: LegalDoc = {
  title: 'Terms of use',
  intro: `These terms explain how you can use ${COMPANY}. By creating an account or using the app you agree to them. Last updated ${LEGAL_UPDATED}.`,
  sections: [
    { h: 'What BizBook is', p: [
      `${COMPANY} is a record-keeping app for small businesses. It helps you note down sales, stock, expenses, debts and jobs, and shows you reports such as profit and loss.`,
      'BizBook does not handle money. It does not take payments, hold funds or move money between accounts. It only records what you tell it.',
    ] },
    { h: 'Your account', p: [
      'You must give a real email address and keep your password and PIN private. You are responsible for what happens under your account, including what people you invite do.',
      'Owners decide who joins their business and what each person can see and do. If you remove someone, they lose access to that business.',
    ] },
    { h: 'Your records', p: [
      'Everything you enter belongs to you. We do not sell it and we do not use it to advertise to you.',
      'Reports and figures are calculated from what you enter. If a cost price is missing, profit is shown as an estimate. Please check important numbers yourself, and do not treat the app as tax, legal or accounting advice.',
    ] },
    { h: 'Working offline', p: [
      'BizBook saves your records on your device first and syncs them when you are online. Keep your device safe, and connect to the internet regularly so your records are backed up to your account.',
    ] },
    { h: 'Using the app properly', p: [
      'Do not use BizBook to break the law, to harm other people, or to try to get into accounts or data that are not yours. Do not try to disrupt or reverse-engineer the service.',
    ] },
    { h: 'Availability and changes', p: [
      'We work to keep BizBook running and accurate, but we cannot promise it will always be available or free of errors. We may update or change features, and we may update these terms. If the changes matter, we will tell you in the app.',
    ] },
    { h: 'Limits of responsibility', p: [
      `${COMPANY} is provided as it is. To the extent the law allows, we are not responsible for losses that come from lost devices, forgotten passwords, wrong entries, internet or power problems, or decisions you make using the reports.`,
    ] },
    { h: 'Ending your use', p: [
      'You can stop using BizBook at any time and export your records first from Settings. You can ask us to delete your account and records through Help and support.',
    ] },
  ],
};

export const PRIVACY: LegalDoc = {
  title: 'Privacy policy',
  intro: `This explains what ${COMPANY} keeps about you and your business, and what we do with it. Last updated ${LEGAL_UPDATED}.`,
  sections: [
    { h: 'What we keep', p: [
      'Your account: your email address and a securely stored password.',
      'Your business: its name, type, phone, address, logo and the people you add as team members.',
      'Your records: items, prices, stock, sales, payments, customers and their phone numbers, debts, expenses, jobs and notes.',
      'Basic technical data needed to run the app, such as sync status and the device you are using.',
    ] },
    { h: 'Why we keep it', p: [
      'To run the app for you: show your records, calculate reports and keep your data safe and in sync across your devices and team.',
      'We do not sell your data, we do not show ads, and we do not share your records with other businesses.',
    ] },
    { h: 'Where it is stored', p: [
      'Your records are stored on your device and in a secure online database that belongs to the service. Your PIN is stored only on your device. It is never sent to us, which is why signing out removes it.',
    ] },
    { h: 'Who can see it', p: [
      'You, and the team members you invite, with the access you give them. Owners can see everything in their business. Managers and staff see only what their role allows.',
      'We only look at your records if it is needed to fix a problem you reported or to keep the service secure, or if the law requires it.',
    ] },
    { h: 'Your customers’ information', p: [
      'If you save your customers’ names and phone numbers, you are responsible for using them fairly and only for your business. Please do not enter anything you do not need.',
    ] },
    { h: 'Your choices', p: [
      'You can edit your records and export them at any time from Settings. You can change or remove your PIN, and sign out of a device.',
      'You can ask us to delete your account and the records in it through Help and support. Once deleted, records cannot be recovered.',
    ] },
    { h: 'Keeping it safe', p: [
      'Data travels over secure connections, and access to each business is limited to its members. No system is perfectly secure, so use a strong password, set a PIN and keep your phone locked.',
    ] },
    { h: 'Changes', p: [
      'If we change how we handle data, we will update this page and tell you in the app.',
    ] },
  ],
};
