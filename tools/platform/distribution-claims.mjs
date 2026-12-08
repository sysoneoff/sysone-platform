import {guard,sql} from './common.mjs';
import {directSpec} from './distribution.mjs';
// Permanent claim ledger for published Windows targets. All operations run inside
// the catalog publication transaction. A game target cannot be shared with another product.
export function distributionClaims(product,kind,distribution){
 const dedicated=kind==='GAME'?1:0,ops=[];
 const spec=directSpec(distribution);
 for(const target of spec.repositories||spec.origins){
  const repo=target.toLowerCase();
  ops.push(guard("NOT EXISTS(SELECT 1 FROM so_distribution_claims WHERE repository=? AND product<>? AND (dedicated=1 OR ?=1))",repo,product,dedicated),
   sql("INSERT INTO so_distribution_claims(repository,product,dedicated) VALUES(?,?,?) ON CONFLICT(repository,product) DO UPDATE SET dedicated=MAX(so_distribution_claims.dedicated,excluded.dedicated)",repo,product,dedicated));
 }
 return ops;
}
