import Link from 'next/link';
import { Logo } from './Icons';
import styles from '@/app/site.module.css';

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.brand} aria-label="Recast Home">
          <Logo /> Recast
        </Link>
        <nav className={styles.nav} aria-label="Main">
          <Link href="/formats">Formats</Link>
          <Link href="/#how" className={styles.hideSmall}>
            How It Works
          </Link>
          <Link href="/#files" className={styles.hideSmall}>
            Your Files
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <span>Recast. Files are deleted automatically.</span>
        <nav aria-label="Footer">
          <Link href="/">Converter</Link>
          <Link href="/formats">Formats</Link>
          <Link href="/#files">Your Files</Link>
        </nav>
      </div>
    </footer>
  );
}
