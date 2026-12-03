-- CALL-02: expand existing user and device records without deleting history.
-- Legacy employees retain branch routing; legacy devices retain audible push.
ALTER TABLE users
  ADD COLUMN assignment_scope varchar(12) NOT NULL DEFAULT 'branch',
  ADD COLUMN floor_id uuid,
  ADD COLUMN area_id uuid;

ALTER TABLE areas ADD CONSTRAINT areas_id_floor_branch_unique UNIQUE (id,floor_id,branch_id);
ALTER TABLE users
  ADD CONSTRAINT users_employee_assignment_check CHECK (
    (assignment_scope = 'branch' AND floor_id IS NULL AND area_id IS NULL)
    OR (role = 'EMPLOYEE' AND assignment_scope = 'floor' AND floor_id IS NOT NULL AND area_id IS NULL)
    OR (role = 'EMPLOYEE' AND assignment_scope = 'area' AND floor_id IS NOT NULL AND area_id IS NOT NULL)
  ),
  ADD CONSTRAINT users_assignment_floor_fk FOREIGN KEY (floor_id,branch_id)
    REFERENCES floors(id,branch_id) ON DELETE RESTRICT,
  ADD CONSTRAINT users_assignment_area_fk FOREIGN KEY (area_id,floor_id,branch_id)
    REFERENCES areas(id,floor_id,branch_id) ON DELETE RESTRICT;

CREATE INDEX users_assignment_floor_idx ON users(floor_id,branch_id) WHERE floor_id IS NOT NULL;
CREATE INDEX users_assignment_area_idx ON users(area_id,floor_id,branch_id) WHERE area_id IS NOT NULL;
CREATE INDEX call_outbox_recipient_call_idx ON call_outbox(recipient_user_id,call_id);

ALTER TABLE employee_push_devices
  ADD COLUMN notification_preference varchar(24) NOT NULL DEFAULT 'sound',
  ADD CONSTRAINT employee_push_devices_notification_preference_check
    CHECK (notification_preference IN ('sound','vibration','sound_and_vibration','disabled'));
