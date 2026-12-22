// Portal de Compras V2 · Detalle por sucursal (tiendas Mas Ferre): venta mensual, número base, existencia y meses de inventario.
// Solo lectura de lab_red / lab_red_inv / lab_red_meta, que se guardan al cargar la plantilla de ventas y las Existencias MF en Admin.
// Lo usan la ficha de clave (Planeación, Histórico de Inventarios) y la hoja «Sucursales» del Excel de Detalle por clave.
(function(){
  'use strict';
  if(window.REDT)return;
  var A=window.REDT={};
  var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
  var nf=function(v,d){return v==null||v===''||isNaN(v)?'—':Number(v).toLocaleString('es-MX',{minimumFractionDigits:d||0,maximumFractionDigits:d||0});};
  var celda=function(el,rot){var bs=el.querySelectorAll('.kv > b');for(var i=0;i<bs.length;i++)if(bs[i].textContent.trim()===rot)return bs[i].nextElementSibling;return null;};
  var metaRed=null;
  var leerMeta=async function(sb){if(metaRed)return metaRed;var m=await sb.from('lab_red_meta').select('*');if(m.error)throw m.error;metaRed={};(m.data||[]).forEach(function(x){metaRed[x.id]=x;});return metaRed;};
  // Filas por tienda de una clave (mismo cálculo para el cuadro desplegable y para el Excel)
  var calcTiendas=function(v,i){
    var mv=(metaRed&&metaRed.ventas&&metaRed.ventas.datos)||{},cerr=mv.cerradas||[],uOk=!v||!i||!v.uv||!i.u||v.uv===i.u,nom={};
    Object.keys((v&&v.t)||{}).concat(Object.keys((i&&i.t)||{})).forEach(function(s){nom[s]=1;});
    var filas=Object.keys(nom).filter(function(s){return cerr.indexOf(s)<0;}).map(function(s){var a=(v&&v.t[s])||[0,null],b=(i&&i.t[s])||[0,0],base=typeof a[1]==='number'?a[1]:null,inv=(b[0]||0)+(b[1]||0);
      return{s:s,v:a[0]||0,b:a[1],ex:b[0]||0,pe:b[1]||0,m:a[0]>0?inv/a[0]:null,dif:base!=null&&uOk?inv-base:null};});
    filas.sort(function(x,y){return(x.dif==null?1e15:x.dif)-(y.dif==null?1e15:y.dif)||y.v-x.v;});
    var T={v:0,b:0,ex:0,pe:0,f:0,sb:0};filas.forEach(function(f){T.v+=f.v;T.ex+=f.ex;T.pe+=f.pe;if(typeof f.b==='number')T.b+=f.b;if(f.dif<0)T.f-=f.dif;if(f.dif>0)T.sb+=f.dif;});
    return{filas:filas,T:T,uOk:uOk};};
  A.calcTiendas=calcTiendas;
  // Hoja «Sucursales» del Excel de Detalle por clave: lo mismo que el cuadro «Ver venta, número base y existencia por sucursal»
  A.tiendasXls=async function(sb,rows,avance){
    await leerMeta(sb);var fi=metaRed.inv&&metaRed.inv.datos&&metaRed.inv.datos.fecha,fiT=fi?String(fi).split('-').reverse().join('/'):'';
    var ks=rows.map(function(r){return Number(r.c);}),V={},I={},lotes=[];for(var j=0;j<ks.length;j+=200)lotes.push(ks.slice(j,j+200));
    var hechos=0,leer=async function(t,dest,sl){for(var o=0;;o+=1000){var q=await sb.from(t).select('clave,datos').in('clave',sl).order('clave').range(o,o+999);if(q.error)throw q.error;(q.data||[]).forEach(function(x){dest[Number(x.clave)]=x.datos;});if(!q.data||q.data.length<1000)break;}};
    var cola=lotes.slice();await Promise.all([0,1,2,3].map(async function(){while(cola.length){var sl=cola.shift();await Promise.all([leer('lab_red',V,sl),leer('lab_red_inv',I,sl)]);hechos++;if(avance)avance(hechos,lotes.length);}}));
    var r2=function(x){return x==null?'':Math.round(x*10)/10;},out=[];
    rows.forEach(function(r){var v=V[Number(r.c)]||null,i=I[Number(r.c)]||null;if(!v&&!i)return;var R=calcTiendas(v,i),cab={'Clave':r.c,'Descripción':r.n,'Marca':r.m,'Comprador':r.comp};
      R.filas.forEach(function(f){out.push(Object.assign({},cab,{'Tienda':f.s,'Venta mensual':r2(f.v),'Número base':typeof f.b==='number'?f.b:(f.b||''),'Existencia':f.ex,'Por llegar':f.pe||0,'Meses de inventario':r2(f.m),
        'Contra su base':f.dif==null?'':f.dif<0?'le faltan '+(-f.dif):f.dif>0?'le sobran '+f.dif:'en su base','Diferencia vs base (pzs)':f.dif==null?'':f.dif,'Existencias al':fiT,'Unidades distintas':R.uOk?'':'existencia en '+i.u+' y venta en '+v.uv}));});
      var T=R.T;out.push(Object.assign({},cab,{'Tienda':'TOTAL '+R.filas.length+' tiendas','Venta mensual':r2(T.v),'Número base':T.b,'Existencia':T.ex,'Por llegar':T.pe,'Meses de inventario':T.v>0?r2((T.ex+T.pe)/T.v):'',
        'Contra su base':(T.f?'faltan '+T.f:'')+(T.f&&T.sb?' · ':'')+(T.sb?'sobran '+T.sb:''),'Diferencia vs base (pzs)':'','Existencias al':fiT,'Unidades distintas':R.uOk?'':'sí'}));});
    return out;};
  A.tiendas=async function(sb,c,det){
    var caja=det.querySelector('div');if(det.dataset.listo)return;det.dataset.listo='1';caja.textContent='Leyendo…';
    try{
      await leerMeta(sb);
      var q=await Promise.all([sb.from('lab_red').select('datos').eq('clave',c).maybeSingle(),sb.from('lab_red_inv').select('datos').eq('clave',c).maybeSingle()]);
      var v=(q[0].data&&q[0].data.datos)||null,i=(q[1].data&&q[1].data.datos)||null;
      if(!v&&!i){caja.innerHTML='<span class="mut">Sin información de tiendas para esta clave'+(metaRed.ventas?'':' (aún no se carga la plantilla de ventas con VENTAS_MF_SUCURSALES)')+'.</span>';return;}
      var R=calcTiendas(v,i),filas=R.filas,T=R.T,uOk=R.uOk;
      var h='<div style="overflow:auto;max-height:300px;margin-top:4px"><table style="width:100%;font-size:11.5px;border-collapse:collapse"><tr style="background:#eef1f7"><th style="text-align:left;padding:3px 6px">Tienda</th><th>Venta mensual</th><th>Número base</th><th>Existencia</th><th>Por llegar</th><th>Meses de inventario</th><th>Contra su base</th></tr>';
      var td=function(x,c2){return '<td style="text-align:right;padding:2px 6px;'+(c2||'')+'">'+x+'</td>';};
      filas.forEach(function(f){h+='<tr style="border-bottom:1px solid #eef1f7"><td style="padding:2px 6px">'+esc(f.s)+'</td>'+td(nf(f.v,1))+td(typeof f.b==='number'?nf(f.b):(f.b?esc(f.b):'—'))+td(nf(f.ex))+td(f.pe?nf(f.pe):'—')+td(f.m!=null?nf(f.m,1):'—')+
        td(f.dif==null?'—':f.dif<0?'le faltan '+nf(-f.dif):f.dif>0?'le sobran '+nf(f.dif):'en su base',f.dif<0?'color:#b91c1c;font-weight:600':f.dif>0?'color:#15803d':'')+'</tr>';});
      h+='<tr style="font-weight:700;background:#f6f8fc"><td style="padding:3px 6px">Total '+filas.length+' tiendas</td>'+td(nf(T.v,1))+td(nf(T.b))+td(nf(T.ex))+td(T.pe?nf(T.pe):'—')+td(T.v>0?nf((T.ex+T.pe)/T.v,1):'—')+td((T.f?'faltan '+nf(T.f):'')+(T.f&&T.sb?' · ':'')+(T.sb?'sobran '+nf(T.sb):''))+'</tr></table></div>';
      var fi=metaRed.inv&&metaRed.inv.datos&&metaRed.inv.datos.fecha;
      h+='<div class="mut" style="font-size:11px;margin-top:3px">Venta mensual = promedio de los últimos 12 meses de cada tienda'+(fi?' · existencias al '+esc(String(fi).split('-').reverse().join('/')):'')+'. Letras en número base: B y BX bloqueada, P pendiente.'+(uOk?'':' <b style="color:#b45309">La existencia viene en '+esc(i.u)+' y la venta en '+esc(v.uv)+': no se comparan contra la base.</b>')+'</div>';
      caja.innerHTML=h;
    }catch(e){det.dataset.listo='';caja.innerHTML='<span class="mut">No se pudo leer el detalle de tiendas'+(/lab_red/.test(String(e.message||e))||e.code==='42P01'?' (faltan las tablas de la red: lab_tablas_03.sql)':'')+'.</span>';}
  };
  // Agrega a la ficha el desplegable «Tiendas» con el detalle por sucursal, debajo de las gráficas de ventas
  // (Mayoreo, Mas Ferre y SANVER); si la ficha no tiene gráficas, va en el cuadro .kv. Se lee hasta que se despliega.
  A.detalle=function(sb,el,r){
    try{
      if(!el||!r||el.dataset.tiendas)return;
      var ds=[].slice.call(el.querySelectorAll('details')).filter(function(d){var sm=d.querySelector('summary');return sm&&/^\s*(▶|►)?\s*Ventas\b/i.test(sm.textContent);});
      var det;
      if(ds.length){
        var ult=ds[ds.length-1];det=document.createElement('details');det.style.marginTop='6px';
        det.innerHTML='<summary style="font-size:12px;color:#1d4ed8;cursor:pointer">Inventario de las tiendas Mas Ferre (venta, número base y existencia por sucursal)</summary><div></div>';
        ult.parentNode.insertBefore(det,ult.nextSibling);
      }else{
        var kv=el.querySelector('.kv');if(!kv)return;
        var ancla=celda(el,'Mas Ferre')||celda(el,'Propuesta');if(!ancla)return;
        var p=ancla.parentNode,b=document.createElement('b'),sp=document.createElement('span');b.textContent='Tiendas';
        sp.innerHTML='<details><summary class="lk" style="cursor:pointer;color:#1d4ed8">Ver venta, número base y existencia por sucursal</summary><div></div></details>';
        var sig=ancla.nextElementSibling;p.insertBefore(b,sig);p.insertBefore(sp,sig);det=sp.querySelector('details');
      }
      el.dataset.tiendas='1';
      det.addEventListener('toggle',function(){if(det.open)A.tiendas(sb,Number(r.c),det);});
    }catch(e){}
  };
})();
