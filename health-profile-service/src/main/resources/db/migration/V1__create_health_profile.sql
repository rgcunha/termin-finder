create table health_profile (
  id        bigint generated always as identity primary key,
  user_id   text not null unique,
  age_group text not null
);

create table last_checkup (
  profile_id bigint not null references health_profile on delete cascade,
  checkup_id text not null,
  period     text not null, -- '2025' or '2026-H2'
  primary key (profile_id, checkup_id)
);
