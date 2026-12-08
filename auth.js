/* Browser-only demonstration, NOT authentication or access control. All client-side
   data and password verifiers can be read or modified. Production requires a real
   backend with secure password hashing, server-verified sessions and class RLS. */
(function () {
  'use strict';
  const KEY = 'linkora_session_v1', ACCOUNTS = 'linkora_demo_accounts_v1';
  const studentPages = ['dashboard.html','profile.html','projects.html','project-details.html','create-project.html','matches.html','applications.html','workspace.html','notifications.html'];
  const page = location.pathname.split('/').pop() || 'index.html';
  const required = studentPages.includes(page) ? 'student' : (page === 'faculty.html' || page === 'teacher-dashboard.html') ? 'teacher' : page === 'admin.html' ? 'admin' : null;
  const home = role => role === 'teacher' ? 'faculty.html' : role === 'admin' ? 'admin.html' : 'dashboard.html';
  function session() { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && ['student','teacher','admin'].includes(s.role) && s.userId && s.name && s.email ? s : null; } catch (_) { return null; } }
  const current = session();
  if (required) {
    document.documentElement.style.visibility = 'hidden';
    if (!current) location.replace(required === 'student' ? 'login.html' : 'teacher-login.html');
    else if (current.role !== required) location.replace(home(current.role));
    else document.documentElement.style.visibility = '';
  } else if ((page === 'login.html' || page === 'teacher-login.html') && current) location.replace(home(current.role));
  const demo = [
    {userId:'u1',name:'Demo Student',email:'student@college.edu',role:'student',cls:'IT/O2',password:'Student@123'},
    {userId:'teacher-demo',name:'Shradha Tawade',email:'teacher@college.edu',role:'teacher',cls:'IT/O2',password:'Teacher@123'},
    {userId:'admin-demo',name:'Demo Admin',email:'admin@college.edu',role:'admin',cls:'IT/O2',password:'Admin@123'}
  ];
  const accounts = () => { try { return JSON.parse(localStorage.getItem(ACCOUNTS)) || []; } catch (_) { return []; } };
  async function hash(value) { const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)); return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join(''); }
  async function createAccount(account, password) {
    const list = accounts();
    if (demo.some(a=>a.email===account.email) || list.some(a=>a.email===account.email)) throw Error('An account with this email already exists.');
    list.push({...account, passwordHash:await hash(password)}); localStorage.setItem(ACCOUNTS, JSON.stringify(list));
  }
  async function signIn(email, password, role) {
    email = email.trim().toLowerCase();
    const account = demo.find(a=>a.email===email) || accounts().find(a=>a.email===email);
    if (!account || !(account.password ? account.password === password : account.passwordHash === await hash(password))) throw Error('Incorrect email or password.');
    if (account.role !== role && !(role === 'teacher' && account.role === 'admin')) throw Error(`This account is not registered as a ${role}. Please use the correct login page.`);
    const {userId,name,role:accountRole,cls,roll,year,branch} = account;
    const s = {userId,name,email,role:accountRole,cls,roll,year,branch}; localStorage.setItem(KEY, JSON.stringify(s));
    location.href = home(accountRole);
  }
  function logout() { localStorage.removeItem(KEY); localStorage.removeItem('lk_teacher_session'); try { const data=JSON.parse(localStorage.getItem('linkora_db_v2')); if(data){data.user=null;localStorage.setItem('linkora_db_v2',JSON.stringify(data));} } catch (_) {} location.href='index.html'; }
  window.LinkoraAuth = {session,home,signIn,logout,createAccount};
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-password-toggle]').forEach(button => {
      const input = document.getElementById(button.dataset.passwordToggle);
      if (!input) return;
      button.addEventListener('click', () => {
        const visible = input.type === 'password';
        input.type = visible ? 'text' : 'password';
        button.textContent = visible ? 'Hide password' : 'Show password';
        button.setAttribute('aria-pressed', String(visible));
      });
    });
    const form=document.querySelector('[data-login-role]');
    if(form) {
      const pwd=form.querySelector('[name=password]');
      form.addEventListener('submit', async e=>{e.preventDefault(); const button=form.querySelector('[type=submit]'), message=form.querySelector('[role=alert]'); button.disabled=true; button.textContent='Signing in…'; message.textContent=''; try { await signIn(form.elements.email.value,pwd.value,form.dataset.loginRole); } catch(err){message.textContent=err.message;button.disabled=false;button.textContent='Log in';} });
    }
    if(page==='index.html' && current) {
      document.querySelectorAll('a[href="register.html"], a[href="login.html"], a[href="teacher-login.html"]').forEach(a=>{ if(a.closest('.hero') || a.textContent.trim().startsWith('Get started') || a.textContent.trim()==='Log in') a.remove(); });
      const nav=document.querySelector('.nav .container'); if(nav){const a=document.createElement('a');a.href=home(current.role);a.className='btn btn-primary btn-sm';a.textContent='Go to my dashboard';nav.appendChild(a);const b=document.createElement('button');b.className='btn btn-ghost btn-sm';b.textContent='Logout';b.onclick=logout;nav.appendChild(b);}
    }
  });
})();
