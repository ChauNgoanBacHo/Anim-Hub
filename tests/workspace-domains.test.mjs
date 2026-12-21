import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceDomains,workspaceUserAllowed,ownershipDomainsAllowed} from '../src/shared/workspace-domains.mjs';
test('existing company config permits both migrated and management domains',()=>{
 assert.deepEqual(workspaceDomains('ENOTION.IO'),['enotion.io','tekgon.com']);
 assert.deepEqual(workspaceDomains('tekgon.com'),['tekgon.com','enotion.io']);
 assert.deepEqual(workspaceDomains('@enotion.io, tekgon.com;ENOTION.IO'),['enotion.io','tekgon.com']);
 assert.deepEqual(workspaceDomains('studio.example'),['studio.example']);
});
test('verified Workspace accounts from either company domain accepted, other accounts rejected',()=>{
 const domains=workspaceDomains('enotion.io');
 for(const email of ['artist@tekgon.com','owner@enotion.io']) for(const hd of domains) assert.equal(workspaceUserAllowed({email,hd,email_verified:true},domains),true);
 for(const user of [
  {email:'x@gmail.com',hd:'enotion.io',email_verified:true},
  {email:'x@tekgon.com.evil.test',hd:'tekgon.com',email_verified:true},
  {email:'x@tekgon.com',hd:'outsider.test',email_verified:true},
  {email:'x@tekgon.com',email_verified:true},
  {email:'x@tekgon.com',hd:'tekgon.com',email_verified:false},
 ]) assert.equal(workspaceUserAllowed(user,domains),false);
});
test('ownership allows company migration while keeping unrelated domains excluded',()=>{
 assert.equal(ownershipDomainsAllowed('artist@tekgon.com','owner@enotion.io'),true);
 assert.equal(ownershipDomainsAllowed('owner@enotion.io','artist@tekgon.com'),true);
 assert.equal(ownershipDomainsAllowed('a@studio.example','b@studio.example'),true);
 assert.equal(ownershipDomainsAllowed('artist@tekgon.com','stranger@gmail.com'),false);
 assert.equal(ownershipDomainsAllowed('a@studio.example','owner@enotion.io'),false);
});
