import styles from './PlatformHome.module.css';
export default function AuraDiamond({motion=true}:{motion?:boolean}){
 return <div className={styles.diamond} data-aura-diamond data-motion={String(motion)} aria-hidden="true"><div className={styles.orbit}/><div className={styles.orbit2}/><img src="/project-one/assets/brand/aura-diamond.webp" alt="" width="960" height="960" fetchPriority="high"/><span className={styles.crystalShine}/><span className={styles.reflection}/></div>;
}

