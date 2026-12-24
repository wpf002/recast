import Link from 'next/link';
import styles from './site.module.css';

export default function NotFound() {
  return (
    <div className={styles.plainBand}>
      <h1 className={styles.title}>Page Not Found</h1>
      <p className={styles.lede}>
        That conversion or page doesn&rsquo;t exist. <Link href="/">Back To The Converter</Link>
      </p>
    </div>
  );
}
