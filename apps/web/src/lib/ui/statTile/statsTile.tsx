import { StatTileProps } from '@/lib/utils/types.utils';
import styles from './statsTile.module.scss'

export default function StatTile(props: StatTileProps) {
  return (
      <div className={`${styles.card} w-100 f-row j-between`}>
        <div className={styles.title}>{props.title}</div>
        <div className={styles.value}>{props.value}</div>
      </div>
  );
}
