import { StatTileProps } from '@/lib/utils/types.utils';
import styles from './statsTile.module.scss'

export default function StatTile(props: StatTileProps) {
  return (
      <div className="w-100 f-row f-wrap j-start a-start g-3 py-3">
        <div className={`${styles.title} ow-anywhere`}>{props.title}</div>
        <div className={`${styles.value} ow-anywhere`}>{props.value}</div>
      </div>
  );
}
