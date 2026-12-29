// All evening data access uses the explicitly named Firestore database.
// Never fall back to (default), including when initialization fails.
import {initializeApp,getApps} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth,GoogleAuthProvider,onAuthStateChanged,signInWithPopup,signOut} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import * as fs from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js';
import {getMessaging,getToken,isSupported} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js';

export const config=Object.freeze({
 apiKey:"AIzaSyAdBI_1FG1JnY-NAopcx6YnApNq7l7OcKA",authDomain:"review-stories-f251f.firebaseapp.com",
 projectId:"review-stories-f251f",storageBucket:"review-stories-f251f-reps-evening",
 messagingSenderId:"974755614972",appId:"1:974755614972:web:8beae3a8378db7df824779"
});
export const databaseId="reps-evening";
export const appName="reps-evening";
if(Object.values(config).some(x=>x.startsWith("__EVENING_")))throw Error("Evening Reps is not configured.");
export const app=getApps().find(a=>a.name===appName)||initializeApp(config,appName);
const database=fs.getFirestore(app,databaseId);
const authInstance=getAuth(app);
const docSnap=s=>({id:s.id,exists:s.exists(),ref:new Doc(s.ref),data:(...a)=>s.data(...a),get:(...a)=>s.get(...a)});
const querySnap=s=>({size:s.size,empty:s.empty,docs:s.docs.map(docSnap),forEach(fn,thisArg){this.docs.forEach(fn,thisArg)}});
class Query {
 constructor(raw){this.raw=raw}
 where(...a){return new Query(fs.query(this.raw,fs.where(...a)))}
 orderBy(...a){return new Query(fs.query(this.raw,fs.orderBy(...a)))}
 limit(n){return new Query(fs.query(this.raw,fs.limit(n)))}
 async get(opts){return querySnap(await (opts?.source==="server"?fs.getDocsFromServer(this.raw):fs.getDocs(this.raw)))}
 onSnapshot(fn,err){return fs.onSnapshot(this.raw,s=>fn(querySnap(s)),err)}
}
class Collection extends Query {
 get id(){return this.raw.id}
 get path(){return this.raw.path}
 doc(id){return new Doc(id===undefined?fs.doc(this.raw):fs.doc(this.raw,id))}
 async add(value){return new Doc(await fs.addDoc(this.raw,value))}
}
class Doc {
 constructor(raw){this.raw=raw}
 get id(){return this.raw.id}
 get path(){return this.raw.path}
 get parent(){return new Collection(this.raw.parent)}
 collection(name){return new Collection(fs.collection(this.raw,name))}
 async get(opts){return docSnap(await (opts?.source==="server"?fs.getDocFromServer(this.raw):fs.getDoc(this.raw)))}
 set(value,opts){return opts===undefined?fs.setDoc(this.raw,value):fs.setDoc(this.raw,value,opts)}
 update(...a){return fs.updateDoc(this.raw,...a)}
 delete(){return fs.deleteDoc(this.raw)}
 onSnapshot(fn,err){return fs.onSnapshot(this.raw,s=>fn(docSnap(s)),err)}
}
function writeOps(raw){
 const out={
  set(d,v,opts){opts===undefined?raw.set(d.raw,v):raw.set(d.raw,v,opts);return out},
  update(d,...a){raw.update(d.raw,...a);return out},
  delete(d){raw.delete(d.raw);return out}
 };
 return out;
}
const db={
 collection(name){return new Collection(fs.collection(database,name))},
 batch(){const raw=fs.writeBatch(database);return {...writeOps(raw),commit:()=>raw.commit()}},
 runTransaction(fn){return fs.runTransaction(database,tx=>fn({...writeOps(tx),get:async d=>docSnap(await tx.get(d.raw))}))}
};
const auth={
 get currentUser(){return authInstance.currentUser},
 onAuthStateChanged:(...a)=>onAuthStateChanged(authInstance,...a),
 signInWithPopup:provider=>signInWithPopup(authInstance,provider),
 signOut:()=>signOut(authInstance)
};
const functions=(region="asia-northeast3")=>({httpsCallable:name=>{
 if(!name.startsWith("evening"))throw Error("Non-evening function blocked");
 return httpsCallable(getFunctions(app,region),name);
}});
const authFn=Object.assign(()=>auth,{GoogleAuthProvider});
const firestoreFn=Object.assign(()=>db,{FieldValue:{serverTimestamp:fs.serverTimestamp},Timestamp:fs.Timestamp});
const messagingFn=Object.assign(()=>({getToken:opts=>getToken(getMessaging(app),opts)}),{isSupported});
export const firebase={
 apps:[app],initializeApp:()=>app,app:()=>({functions}),auth:authFn,
 firestore:firestoreFn,functions,messaging:messagingFn
};
