// Formules du fork dans state/tools_state.dart et models/workout.dart.
const effort=[1,.978,.955,.939,.922,.907,.892,.878,.863,.85,.837,.824,.811,.799,.786,.774,.762,.751,.739,.723,.707,.694,.68,.667,.653,.64,.626,.613,.599,.586,.574]
export const rounded=(kg:number)=>Math.round(kg/2.5)*2.5
export const share=(reps:number,rpe:number)=>effort[(reps-1)*2+Math.round((10-rpe)*2)]
export function points(wilks:boolean,male:boolean,body:number,total:number){
 const coefficients=wilks
 ? male?[-216.0475144,16.2606339,-.002388645,-.00113732,7.01863e-6,-1.291e-8]:[594.31747775582,-27.23842536447,.82112226871,-.00930733913,4.731582e-5,-9.054e-8]
 : male?[-307.75076,24.0900756,-.1918759221,.0007391293,-.000001093]:[-57.96288,13.6175032,-.1126655495,.0005158568,-.0000010706]
 const bw=Math.min(wilks?(male?201.9:154.53):(male?210:150),Math.max(wilks&&!male?26.51:40,body))
 return 500*total/coefficients.reduceRight((sum,n)=>sum*bw+n,0)
}
export function plates(target:number,bar:number){
 let remaining=Math.max(0,(target-bar)/2)
 const result:[number,number][]=[]
 for(const size of [25,20,15,10,5,2.5,1.25]){
  const n=Math.floor(remaining/size)
  if(n)result.push([size,n])
  remaining-=size*n
 }
 return {result,actual:Math.max(target,bar)-remaining*2}
}
