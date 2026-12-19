import Breadcrumbs from './Breadcrumbs';

type Props = { title: string; path: string; updated: string; children: React.ReactNode };

/** Plain reading layout for the policy pages. */
export default function LegalPage({ title, path, updated, children }: Props) {
  return (
    <article className="container-page pb-28 pt-8">
      <Breadcrumbs items={[{ name: title, href: path }]} />
      <header className="mt-12 max-w-3xl">
        <p className="eyebrow-rule">Legal</p>
        <h1 className="h-display mt-6">{title}</h1>
        <p className="mt-6 text-sm text-muted">Last updated {updated}</p>
      </header>
      <div className="mt-14 max-w-3xl space-y-6 text-[16.5px] leading-[1.8] [&_h2]:mt-14 [&_h2]:text-[2rem] [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">{children}</div>
    </article>
  );
}
