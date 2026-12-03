// Create an independent pending subscription using Jubran's current plan.
export async function cloneSubscription(client,sourceId,targetId){
 if(sourceId===targetId)throw new Error("Invalid subscription scope");
 const {rows}=await client.query("SELECT s.plan_id,s.period FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.restaurant_id=$1 AND s.status='active' AND s.starts_at<=now() AND s.grace_ends_at>now() AND p.is_active=true",[sourceId]);
 if(rows.length!==1)throw new Error("Jubran must have exactly one eligible active plan");
 const {rowCount}=await client.query("INSERT INTO subscriptions(restaurant_id,plan_id,period,status) VALUES($1,$2,$3,'pending')",[targetId,rows[0].plan_id,rows[0].period]);
 if(rowCount!==1)throw new Error("Subscription insertion failed");
 return {status:"pending",period:rows[0].period};
}
