import { StatTileProps } from '@/lib/utils/types.utils';
import styles from './statsTile.module.scss'

export default function StatTile(props: StatTileProps) {
  
    const cardClass = `${styles.card} w-100 h-100 f-row j-between a-center mb-5`;
    const titleClass = `${styles.stat}`;
    const valueClass = `${styles.stat}`;

    return (
    <>
      <div className={cardClass}>
        <div className={titleClass}>{props.title}</div>
        <div className={valueClass}>{props.value}</div>
      </div>
    </>
  );
}
