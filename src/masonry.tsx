import {useLayoutEffect,useRef,type ReactNode} from 'react';

// Preserve the keyed DOM (including scroll and focus). Repack only on layout edits.
export function Masonry({layout,children}:{layout:string;children:ReactNode}){
  const grid=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const host=grid.current!;
    const items=Array.from(host.children) as HTMLElement[];
    let columns=0,assignment:number[]=[];
    const position=()=>{
      const count=getComputedStyle(host).gridTemplateColumns.split(' ').length;
      const width=(host.clientWidth-8*(count-1))/count;
      if(columns!==count){columns=count;assignment=[];}
      const heights=Array(count).fill(0);
      for(const item of items)item.style.width=width+'px';
      const sizes=items.map(x=>x.offsetHeight);
      items.forEach((item,i)=>{
        const col=assignment[i]??=heights.indexOf(Math.min(...heights));
        item.style.left=col*(width+8)+'px';
        item.style.top=heights[col]+'px';
        heights[col]+=sizes[i]+8;
      });
      host.style.height=Math.max(0,Math.max(...heights)-8)+'px';
    };
    position();
    const observer=new ResizeObserver(position);
    [host,...items].forEach(x=>observer.observe(x));
    return ()=>observer.disconnect();
  },[layout]);
  return <div ref={grid} className="panels-grid masonry">{children}</div>;
}
