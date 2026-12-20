UPDATE banner
SET title = '취향 저격 미니 피규어',
    subtitle = '내 책상에 둘 하나, 친구에게 선물할 하나를 골라보세요.'
WHERE id = 1 AND product_id IS NULL
  AND title = '책상 위의 작은 친구들'
  AND subtitle = '매일 눈이 마주치는 나만의 미니 피규어를 찾아보세요.';
