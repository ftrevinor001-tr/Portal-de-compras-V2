// OTIF por proveedor (dic-2026, lineamientos de Dirección para Fernando)
// · Se mide por PROVEEDOR y por LÍNEA (OC + clave). Solo sucursal SANVER, solo CEDI (sin entregas directas), sin OCs canceladas.
// · Fecha compromiso = fecha de la OC + lead time del PROVEEDOR (el tiempo de entrega más común de sus claves, en días;
//   se puede fijar a mano en plan_proveedores.lead_time_dias). La fecha que capturan los compradores ya no se usa.
// · 27-dic-2026: OTIF = partidas a tiempo Y completas / total de partidas. On Time = primer recibo dentro del compromiso;
//   In Full = de las a tiempo, las que se completaron dentro del compromiso. El OTIF nunca supera al On Time.
// · Sin llegar completa: si ya pasó su compromiso = NO CUMPLE; si aún no vence = PENDIENTE (no cuenta todavía).
// · MENSUAL: proveedor con OC en todos los meses del año (hasta el mes en curso) → OTIF por mes en que se fincó la OC.
//   ANUAL: el resto (OCs saltando meses) → un OTIF con todas sus OCs fincadas en el año.
// · OCs viejas sin detalle por clave (antes de que el portal leyera las líneas, ~oct-2026): las claves salen de los recibos
//   (RP01-24) y cada clave con recibo cuenta como COMPLETA (decisión de Fernando 26-dic-2026; la regla del Back Order
//   castigaba de más: en oct–dic el 67% de las claves de OCs con BO cancelado sí llegaron completas). La OC sin ningún
//   recibo con BO CANCELADO = NO LLEGÓ.
// Base guardada en Storage respaldos/plan/otif/base.json.gz: {ocs:{folio:[fecha,prov,suc,est,bo,ed]}, rec:{'folio|clave':[[fecha,cant,folioEntrada],...]}}
// Se arma una vez con el RP01-23 y el RP01-24 del año y se mantiene al día con los que se suben en Cálculo diario.
(function(){
  const O={};const RUTA='plan/otif/base.json.gz';
  const NN=v=>P.norm(v).replace(/[_ ]/g,'');
  const idx=(H,...ns)=>{for(const n of ns){const i=H.indexOf(NN(n));if(i>=0)return i;}return -1;};
  const fila=(aoa,req)=>{for(let i=0;i<Math.min(40,aoa.length);i++){const H=(aoa[i]||[]).map(NN);if(req.every(alts=>alts.some(a=>H.includes(NN(a)))))return{i,H};}return null;};
  // ── RP01-23 Órdenes de compra (encabezados de OC) ──
  O.leerOCs=(aoa,sinED)=>{
    const h=fila(aoa,[['FOLIO'],['SUCURSAL'],['PROVEEDOR'],['ESTATUS'],['BACK ORDER','BACKORDER']]);if(!h)return null;
    const H=h.H,iF=idx(H,'FOLIO'),iS=idx(H,'SUCURSAL'),iD=idx(H,'FECHA'),iP=idx(H,'PROVEEDOR'),iO=idx(H,'OBSERVACIONES'),iE=idx(H,'ESTATUS'),iB=idx(H,'BACK ORDER','BACKORDER'),iC=idx(H,'COMPRADOR CAPTURO','COMPRADOR_CAPTURO');
    const sin=[...(sinED||new Set(P.R.SIN_ED_DEF))];const m={};let n=0;
    for(let r=h.i+1;r<aoa.length;r++){const x=aoa[r]||[];const f=P.clave(x[iF]);if(f==null)continue;const fe=P.fecha(x[iD]);if(!fe)continue;
      let c=P.norm(iC>=0?x[iC]:'');sin.forEach(s=>{if(c.indexOf(s)===0)c=s;});
      const ed=P.edOC(f,P.destinoED(iO>=0?String(x[iO]||''):''),c,new Set(sin))?1:0;
      m[f]=[fe,String(x[iP]||'').trim(),P.norm(x[iS]),P.norm(x[iE]),P.norm(x[iB]),ed];n++;}
    return{ocs:m,n};
  };
  // ── RP01-24 Historial de recibo (detallado): recibos por OC y clave; los folios de entrada cancelados no cuentan ──
  O.leerRecibos=(aoa,fuera)=>{
    const h=fila(aoa,[['FOLIO DE ENTRADA','FOLIOENTRADA'],['FOLIO ORD COM','FOLIOORDCOM'],['CANTIDAD RECIBIDA'],['IDARTICULO','CLAVE']]);if(!h)return null;
    const H=h.H,iF=idx(H,'FOLIO DE ENTRADA','FOLIOENTRADA'),iO=idx(H,'FOLIO ORD COM','FOLIOORDCOM'),iK=idx(H,'IDARTICULO','CLAVE','ID ARTICULO'),iQ=idx(H,'CANTIDAD RECIBIDA'),iD=idx(H,'FECHA RECIBO','FECHARECIBO'),iE=idx(H,'STATUSDESC','ESTATUS','STATUS');
    const FU=new Set((fuera||['CANCELADO']).map(P.norm));const m={},canc=new Set();let n=0,desde=null,hasta=null;
    for(let r=h.i+1;r<aoa.length;r++){const x=aoa[r]||[];const oc=P.clave(x[iO]),k=P.clave(x[iK]),f=P.fecha(x[iD]),q=P.num(x[iQ]),fe=P.clave(x[iF])||0;if(oc==null||k==null||!f||!(q>0))continue;
      if(iE>=0&&FU.has(P.norm(x[iE]))){if(fe)canc.add(fe);continue;}
      const a=m[oc+'|'+k]||(m[oc+'|'+k]=[]);const e=a.find(y=>y[2]===fe&&fe);if(e)e[1]=Math.round((e[1]+q)*1e4)/1e4;else a.push([f,q,fe]);n++;
      if(!desde||f<desde)desde=f;if(!hasta||f>hasta)hasta=f;}
    return{rec:m,n,canc:[...canc],desde,hasta};
  };
  // Junta lo nuevo con la base guardada: las OCs se reemplazan por folio; los recibos, por OC (todas las líneas de esa OC que vengan en el archivo)
  // Recibos: se juntan por folio de entrada (un archivo de un solo mes no borra lo de los otros meses); los folios de entrada
  // que el archivo trae cancelados se quitan de toda la base.
  O.juntar=(base,ocs,recs)=>{
    const b=base||{ocs:{},rec:{}};if(ocs)Object.assign(b.ocs,ocs);
    if(recs&&recs.rec){Object.entries(recs.rec).forEach(([k,nv])=>{const ant=b.rec[k]||[];const fe=new Set(nv.map(x=>x[2]).filter(Boolean));b.rec[k]=ant.filter(x=>!x[2]||!fe.has(x[2])).concat(nv);});
      const C=new Set(recs.canc||[]);if(C.size)Object.keys(b.rec).forEach(k=>{const v=b.rec[k].filter(x=>!C.has(x[2]));if(v.length)b.rec[k]=v;else delete b.rec[k];});}
    b.actualizado=new Date().toISOString();return b;
  };
  // Para la Carga del día y Admin: lee de cada hoja lo que sirva (RP01-23 y/o RP01-24), lo junta con la base y la guarda
  O.actualizar=async(sb,hojas,log,sinED)=>{
    let ocs=null,rec=null;
    hojas.forEach(aoa=>{const a=O.leerOCs(aoa,sinED);if(a&&a.n){ocs=Object.assign(ocs||{},a.ocs);if(log)log.msg('   📦 OTIF: '+a.n.toLocaleString('es-MX')+' OCs (RP01-23)');return;}
      const r=O.leerRecibos(aoa);if(r&&r.n){rec=rec?{rec:Object.assign(rec.rec,r.rec),canc:rec.canc.concat(r.canc)}:r;if(log)log.msg('   📦 OTIF: '+r.n.toLocaleString('es-MX')+' recibos por clave del '+r.desde+' al '+r.hasta+' (RP01-24)'+(r.canc.length?' · '+r.canc.length+' entradas canceladas fuera':''));}});
    if(!ocs&&!rec)return false;
    const base=O.juntar(await O.cargar(sb),ocs,rec);const kb=await O.guardar(sb,base);
    if(log)log.msg('   ✅ Base del OTIF por proveedor actualizada: '+Object.keys(base.ocs).length.toLocaleString('es-MX')+' OCs · '+Object.keys(base.rec).length.toLocaleString('es-MX')+' líneas con recibo ('+Math.round(kb/1024)+' KB)');
    return true;
  };
  O.cargar=async sb=>{
    const{data,error}=await sb.storage.from('respaldos').download(RUTA+'?t='+Date.now());
    if(error){if(/not.?found|400|404/i.test(error.message||'')||error.statusCode==='404')return null;throw error;}
    const t=await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text();return JSON.parse(t);
  };
  O.guardar=async(sb,base)=>{
    const gz=await new Response(new Blob([JSON.stringify(base)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const{error}=await sb.storage.from('respaldos').upload(RUTA,gz,{upsert:true,contentType:'application/gzip'});if(error)throw error;return gz.size;
  };
  // Lead time por proveedor (días): manual (plan_proveedores) o el tiempo de entrega más común de sus claves (meses × 30)
  O.leadTimes=(lineasProvClave,ltClave,manual)=>{
    const cnt={};lineasProvClave.forEach(([p,k])=>{const lt=Number(ltClave.get(Number(k)));if(!(lt>0))return;const d=Math.round(lt*P.R.DIAS_MES);const o=cnt[p]||(cnt[p]={});o[d]=(o[d]||0)+1;});
    const out=new Map();Object.entries(cnt).forEach(([p,o])=>{const d=Object.entries(o).sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0][0];out.set(p,{dias:Number(d),origen:'claves'});});
    (manual||[]).forEach(r=>{if(Number(r.lead_time_dias)>0)out.set(r.proveedor,{dias:Number(r.lead_time_dias),origen:'manual'});});
    return out;
  };
  const sumarDias=(f,d)=>{const x=new Date(f+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+Math.round(d));return x.toISOString().slice(0,10);};
  // ── Cálculo ──
  // base: {ocs,rec} · lineas: plan_oc_lineas (folio,clave,proveedor,comprador,cantidad_ped,cancelada,entrega_directa,cerrada_en) · ltClave: Map clave → meses
  // opc: {anio, hoy, manual:[plan_proveedores], suc:'SANVER'}
  O.calcular=(base,lineas,ltClave,opc)=>{
    opc=opc||{};const hoy=opc.hoy||new Date().toISOString().slice(0,10),anio=String(opc.anio||hoy.slice(0,4)),suc=P.norm(opc.suc||'SANVER');
    const L=new Map();(lineas||[]).forEach(l=>{if(opc.fuera&&opc.fuera.has(Number(l.clave)))return;const f=Number(l.folio);(L.get(f)||L.set(f,[]).get(f)).push(l);});
    const FU=opc.fuera||new Set();   // claves de estatus que no se consideran (insumos, regalos, SW, sobrepedido, descontinuadas…)
    const R=new Map();const porOC=new Map();Object.entries(base.rec||{}).forEach(([k,v])=>{const[f,c]=k.split('|').map(Number);if(FU.has(c))return;R.set(k,v);(porOC.get(f)||porOC.set(f,[]).get(f)).push(c);});
    // OCs del año que cuentan
    const ocs=[];Object.entries(base.ocs||{}).forEach(([f,o])=>{const[fe,prov,s,est,bo,ed]=o;if(String(fe).slice(0,4)!==anio||s!==suc||est==='CANCELADO'||ed||!P.provAnaliza(prov))return;ocs.push({folio:Number(f),fecha:fe,prov,bo});});
    // las OCs que el portal ya lee por clave (plan_oc_lineas) aunque no vengan en la base
    L.forEach((ls,f)=>{if(base.ocs&&base.ocs[f])return;const l=ls[0];const fe=String(l.fecha_oc||'').slice(0,10);if(fe.slice(0,4)!==anio||!P.provAnaliza(l.proveedor)||ls.every(x=>x.entrega_directa||x.cancelada))return;ocs.push({folio:f,fecha:fe,prov:l.proveedor,bo:'',soloLineas:true});});
    if(FU.size){const crudo=new Map();Object.keys(base.rec||{}).forEach(k=>{const[f,c]=k.split('|').map(Number);(crudo.get(f)||crudo.set(f,[]).get(f)).push(c);});
      (lineas||[]).forEach(l=>{const f=Number(l.folio);(crudo.get(f)||crudo.set(f,[]).get(f)).push(Number(l.clave));});
      ocs.forEach(o=>{const cs=crudo.get(o.folio);if(cs&&cs.length&&cs.every(c=>FU.has(c)))o.todoFuera=true;});}
    // lead times por proveedor con las claves de sus OCs
    const pk=[];ocs.forEach(o=>{(L.get(o.folio)||[]).forEach(l=>pk.push([o.prov,l.clave]));(porOC.get(o.folio)||[]).forEach(c=>pk.push([o.prov,c]));});
    const LT=O.leadTimes(pk,ltClave,opc.manual);
    const out=[];
    ocs.forEach(o=>{
      const lt=LT.get(o.prov),ref=lt?sumarDias(o.fecha,lt.dias):null,hol=lt?P.otifHolgura(lt.dias/P.R.DIAS_MES):P.R.OTIF_HOL_DIAS,lim=ref?sumarDias(ref,hol):null;
      const vencida=lim!=null&&lim<hoy;
      const mk=(clave,ped,rec,inFullHdr,comp)=>{
        rec=(rec||[]).slice().sort((a,b)=>a[0]<b[0]?-1:1);const tot=rec.reduce((t,r)=>t+r[1],0);
        let fFull=null;
        if(ped!=null){let s=0;for(const r of rec){s+=r[1];if(s>=ped-1e-9){fFull=r[0];break;}}}
        else if(inFullHdr&&rec.length)fFull=rec[rec.length-1][0];
        // 27-dic-2026 (Fernando): OTIF = partidas que llegaron A TIEMPO y COMPLETAS / total de partidas.
        // On Time = la partida llegó (primer recibo) a más tardar en su fecha compromiso. De esas, In Full = se completó
        // también dentro del compromiso. Así el OTIF nunca supera al On Time (100 partidas, 75 a tiempo, 70 completas → 70%).
        const pri=rec.length?rec[0][0]:null,ult=rec.length?rec[rec.length-1][0]:null;let estado,ot=null,inf=null;
        if(!ref)estado='SIN LEAD TIME';
        else{ot=!!pri&&pri<=lim;inf=!!fFull&&fFull<=lim;
          if(inf)estado='A TIEMPO Y COMPLETA';
          else if(fFull)estado=ot?'A TIEMPO, SE COMPLETÓ TARDE':'TARDE';
          else if(ped==null&&o.bo==='CANCELADO')estado='NO LLEGÓ (BO CANCELADO)';
          else if(vencida)estado=ot?'A TIEMPO PERO INCOMPLETA':rec.length?'TARDE E INCOMPLETA':'NO LLEGÓ (VENCIDA)';
          else{estado='PENDIENTE';ot=inf=null;}}
        out.push({folio:o.folio,fecha_oc:o.fecha,mes:o.fecha.slice(0,7),proveedor:o.prov,clave,comprador:comp||'',pedido:ped,recibido:tot,f_primer:pri,f_completa:fFull,ult_recibo:ult,
          lead:lt?lt.dias:null,lead_origen:lt?lt.origen:'',ref,hol,estado,on_time:ot,in_full:inf,ok:estado==='A TIEMPO Y COMPLETA',pendiente:estado==='PENDIENTE'||estado==='SIN LEAD TIME',
          fuente:ped!=null?'por clave':'Back Order de la OC',bo:o.bo});};
      const ls=(L.get(o.folio)||[]).filter(l=>!l.entrega_directa);
      if(ls.length){ls.forEach(l=>{if(l.cancelada&&!(R.get(o.folio+'|'+l.clave)||[]).length)return;mk(Number(l.clave),Number(l.cantidad_ped),R.get(o.folio+'|'+l.clave),false,l.comprador);});return;}
      if(o.soloLineas)return;
      const cs=porOC.get(o.folio)||[];
      if(cs.length)cs.forEach(c=>mk(c,null,R.get(o.folio+'|'+c),true));   // 26-dic-2026 (Fernando): clave con recibo = completa
      else if((o.bo==='CANCELADO'||o.bo==='PENDIENTE')&&!o.todoFuera)mk(null,null,[],false);   // OC que nunca tuvo recibo
    });
    // clasificación por proveedor
    const mesHoy=hoy.slice(0,4)===anio?Number(hoy.slice(5,7)):12;
    // meses con OC: solo OCs que sí cuentan (con alguna línea fuera de los estatus excluidos)
    const meses={};const conLinea=new Set(out.map(x=>x.folio));ocs.forEach(o=>{if(!conLinea.has(o.folio))return;(meses[o.prov]||(meses[o.prov]=new Set())).add(Number(o.fecha.slice(5,7)));});
    const tipo=p=>{const s=meses[p]||new Set();for(let m=1;m<=mesHoy;m++)if(!s.has(m))return'ANUAL';return'MENSUAL';};
    const mesesN={};Object.keys(meses).forEach(p=>mesesN[p]=meses[p].size);
    out.forEach(x=>{x.tipo=tipo(x.proveedor);});
    return{lineas:out,provs:O.agrupar(out,mesesN),anio,hoy,mesHoy,mesesN};
  };
  // Resumen por proveedor de un grupo de líneas (sirve también para las líneas filtradas por comprador, grupo o mes)
  O.agrupar=(lineas,mesesN)=>{
    const res={};const add=(o,x)=>{o.n++;if(x.pendiente){o.pend++;return;}o.cal++;if(x.ok)o.ok++;else o.no++;if(x.on_time)o.ot++;if(x.in_full)o.inf++;};
    const nuevo=()=>({n:0,cal:0,ok:0,no:0,pend:0,ot:0,inf:0});
    lineas.forEach(x=>{const r=res[x.proveedor]||(res[x.proveedor]={proveedor:x.proveedor,tipo:x.tipo,lead:x.lead,lead_origen:x.lead_origen,ocs:new Set(),tot:nuevo(),mes:{}});
      r.ocs.add(x.folio);add(r.tot,x);add(r.mes[x.mes]||(r.mes[x.mes]=nuevo()),x);});
    return Object.values(res).map(r=>({...r,ocs:r.ocs.size,meses_con_oc:(mesesN||{})[r.proveedor]||0,otif:r.tot.cal?r.tot.ok/r.tot.cal:null,on_time:r.tot.cal?r.tot.ot/r.tot.cal:null,in_full:r.tot.ot?r.tot.inf/r.tot.ot:null}))   // In Full = de las que llegaron a tiempo, cuántas completas
      .sort((a,b)=>b.tot.n-a.tot.n);
  };
  window.OTIF=O;
})();
