-- Outside the profile aggregate, so that saving a profile never rewrites it.
create table reminder (
  profile_id bigint not null references health_profile on delete cascade,
  checkup_id text not null, -- the Kotlin constant, such as 'DENTIST', as in last_checkup
  primary key (profile_id, checkup_id)
);
