import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  FORMATS,
  getFormat,
  pairSlug,
  parsePairSlug,
  planConversion,
  targetsFor,
  type FormatId,
} from '@recast/formats';
import { Converter } from '@/components/Converter';
import { POPULAR_PAIRS } from '@/lib/popular';
import styles from '../site.module.css';

interface PageProps {
  params: Promise<{ pair: string }>;
}

/** Popular pairs are built ahead of time; any other valid pair renders on first request. */
export function generateStaticParams() {
  return POPULAR_PAIRS.map(([from, to]) => ({ pair: pairSlug(from, to) }));
}

function resolve(slug: string): { from: FormatId; to: FormatId } | null {
  const pair = parsePairSlug(decodeURIComponent(slug));
  return pair && planConversion(pair.from, pair.to) ? pair : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const pair = resolve((await params).pair);
  if (!pair) return { title: 'Not Found' };
  const from = getFormat(pair.from);
  const to = getFormat(pair.to);
  return {
    title: `${from.label} To ${to.label} Converter`,
    description: `Convert ${from.label} (${from.name}) to ${to.label} (${to.name}) online. No account.`,
  };
}

export default async function PairPage({ params }: PageProps) {
  const pair = resolve((await params).pair);
  if (!pair) notFound();
  const from = getFormat(pair.from);
  const to = getFormat(pair.to);
  const steps = planConversion(pair.from, pair.to)?.length ?? 1;

  const otherTargets = targetsFor(pair.from).filter((id) => id !== pair.to && id !== pair.from);
  const otherSources = FORMATS.map((f) => f.id).filter(
    (id) => id !== pair.from && id !== pair.to && planConversion(id, pair.to),
  );

  return (
    <>
      <Converter
        key={`${pair.from}-${pair.to}`}
        initialFrom={pair.from}
        initialTo={pair.to}
        heading={
          <>
            <h1 className={styles.title}>
              {from.label} To {to.label} Converter
            </h1>
            <p className={styles.lede}>
              Convert {from.label} files to {to.label}.
              {steps > 1
                ? ` Recast chains ${steps} steps to get there and hands back one file.`
                : ' No account, nothing to install.'}
            </p>
          </>
        }
      />

      <div className={styles.sections}>
        <div className={styles.pairCards}>
          <section className={styles.card} aria-labelledby="about-from">
            <div className={styles.cardHead}>
              <h2 id="about-from" className={styles.cardTitle}>
                {from.label}
              </h2>
              <span className={styles.count}>{from.name}</span>
            </div>
            <p className={styles.cardText}>{from.about}</p>
            <h3 className={styles.subhead}>Convert {from.label} To</h3>
            <ul className={styles.chips}>
              {otherTargets.map((id) => (
                <li key={id}>
                  <Link href={`/${pairSlug(pair.from, id)}`} className={styles.chip}>
                    {getFormat(id).label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.card} aria-labelledby="about-to">
            <div className={styles.cardHead}>
              <h2 id="about-to" className={styles.cardTitle}>
                {to.label}
              </h2>
              <span className={styles.count}>{to.name}</span>
            </div>
            <p className={styles.cardText}>{to.about}</p>
            <h3 className={styles.subhead}>Convert To {to.label} From</h3>
            <ul className={styles.chips}>
              {otherSources.map((id) => (
                <li key={id}>
                  <Link href={`/${pairSlug(id, pair.to)}`} className={styles.chip}>
                    {getFormat(id).label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
