-- Keep the existing inventory and purchase history for previous owners.
update planner_private.game_items set retired=1 where id='western' and retired=0;
