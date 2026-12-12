export const routes=['燈塔海峽','雪山湯宿','櫻花河岸','港灣夜城','極光冰湖','晚霞風車','竹影流螢'];
export const ambience=[
  [1,1,1,1],[.16,.24,.84,.82],[.64,.39,.86,.71],[.87,.76,.98,.88],
  [.08,.20,.68,.94],[.45,.71,.89,1],[.82,.25,.76,.61]
];
export function tour(start=0,random=Math.random){
  const all=routes.map((_,i)=>i);
  let current=start,pool=all.filter(i=>i!==start),steps=0;
  return {
    get current(){return current},
    choose(id){if(Number.isInteger(id)&&routes[id]){current=id;pool=all.filter(i=>i!==id);steps=0;}},
    advance(options){
      if(!options.autoRoute||++steps<2)return current;
      steps=0;
      if(!options.shuffle){
        current=(current+1)%routes.length;
        pool=all.filter(i=>i!==current);
        return current;
      }
      // The starting stop belongs to the first round. Later rounds include
      // every stop, but their first draw must differ from the previous one.
      if(!pool.length)pool=all.slice();
      const choices=pool.filter(i=>i!==current);
      current=choices[Math.floor(random()*choices.length)];
      pool.splice(pool.indexOf(current),1);
      return current;
    }
  };
}
