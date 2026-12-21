const connection = new Promise((resolve,reject)=>{
  const request=indexedDB.open('idehub-data',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('accounts');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});

export async function accountRecord(userId, value) {
  const db=await connection;
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('accounts',value===undefined?'readonly':'readwrite');
    const store=tx.objectStore('accounts');
    const request=value===undefined?store.get(userId):store.put(value,userId);
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=tx.onerror=()=>reject(tx.error||request.error);
  });
}
